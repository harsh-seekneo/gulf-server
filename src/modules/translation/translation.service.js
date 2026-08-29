const SUPPORTED_LANGUAGES = new Set(["en", "ar"]);
const MAX_TEXT_LENGTH = 5000;

let warnedMissingKey = false;

export const resolveLanguage = (req = {}) => {
  const rawLanguage =
    req.query?.lang ||
    req.query?.language ||
    req.headers?.["x-language"] ||
    req.headers?.["accept-language"] ||
    "en";
  const language = String(rawLanguage).toLowerCase().split(",")[0].split("-")[0].trim();

  return SUPPORTED_LANGUAGES.has(language) ? language : "en";
};

const getApiKey = () =>
  process.env.GOOGLE_TRANSLATE_API_KEY ||
  process.env.GOOGLE_TRANSLATION_API_KEY ||
  process.env.GOOGLE_CLOUD_TRANSLATION_API_KEY ||
  process.env.CLOUD_TRANSLATION_API_KEY ||
  process.env.TRANSLATE_API_KEY ||
  "";

const decodeHtmlEntities = (value = "") =>
  String(value)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

const getValue = (target, path) =>
  String(path)
    .split(".")
    .reduce((current, key) => (current == null ? undefined : current[key]), target);

const setValue = (target, path, value) => {
  const parts = String(path).split(".");
  const last = parts.pop();
  let current = target;

  for (const part of parts) {
    if (!current[part] || typeof current[part] !== "object") {
      current[part] = {};
    }

    current = current[part];
  }

  current[last] = value;
};

const getCacheEntry = (document, language, path) =>
  getValue(document, `translations.${language}.${path}`);

const shouldTranslateText = (value) => {
  const text = String(value || "").trim();

  if (!text || text.length > MAX_TEXT_LENGTH) return false;
  if (!/[A-Za-z]/.test(text)) return false;
  if (/^https?:\/\//i.test(text)) return false;
  if (/^[A-Z0-9\s.,:+\-_/()[\]#%]+$/.test(text) && /\d/.test(text)) return false;

  return true;
};

const translateTexts = async (texts, language) => {
  if (language === "en" || !texts.length) {
    return texts;
  }

  const apiKey = getApiKey();

  if (!apiKey) {
    if (!warnedMissingKey) {
      console.warn("[translation] Google Translation API key is missing; returning English text.");
      warnedMissingKey = true;
    }

    return texts;
  }

  try {
    const response = await fetch(
      `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          q: texts,
          source: "en",
          target: language,
          format: "text",
        }),
      },
    );

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      console.error("[translation] Google Translation API failed", response.status, body);
      return texts;
    }

    const payload = await response.json();
    const translations = payload?.data?.translations || [];

    return texts.map((text, index) =>
      translations[index]?.translatedText
        ? decodeHtmlEntities(translations[index].translatedText)
        : text,
    );
  } catch (error) {
    console.error("[translation] Google Translation API error", error);
    return texts;
  }
};

const getDocumentId = (document) => document?._id || document?.id || null;

export const translateDocuments = async ({
  documents = [],
  model = null,
  language = "en",
  paths = [],
}) => {
  if (language === "en" || !Array.isArray(documents) || !documents.length || !paths.length) {
    return documents;
  }

  const pending = [];
  const textIndexByKey = new Map();
  const uniqueTexts = [];

  for (const document of documents) {
    for (const path of paths) {
      const value = getValue(document, path);

      if (Array.isArray(value)) {
        value.forEach((item, itemIndex) => {
          if (!shouldTranslateText(item)) return;

          const source = String(item).trim();
          const cachePath = `${path}.${itemIndex}`;
          const cached = getCacheEntry(document, language, cachePath);

          if (cached?.source === source && cached?.value) {
            document[path][itemIndex] = cached.value;
            return;
          }

          const key = source.toLowerCase();
          if (!textIndexByKey.has(key)) {
            textIndexByKey.set(key, uniqueTexts.length);
            uniqueTexts.push(source);
          }

          pending.push({ document, path, cachePath, source, index: textIndexByKey.get(key), arrayIndex: itemIndex });
        });
        continue;
      }

      if (!shouldTranslateText(value)) continue;

      const source = String(value).trim();
      const cached = getCacheEntry(document, language, path);

      if (cached?.source === source && cached?.value) {
        setValue(document, path, cached.value);
        continue;
      }

      const key = source.toLowerCase();
      if (!textIndexByKey.has(key)) {
        textIndexByKey.set(key, uniqueTexts.length);
        uniqueTexts.push(source);
      }

      pending.push({ document, path, cachePath: path, source, index: textIndexByKey.get(key) });
    }
  }

  if (!pending.length) {
    return documents;
  }

  const translatedTexts = await translateTexts(uniqueTexts, language);
  const updatesByDocumentId = new Map();

  for (const item of pending) {
    const translated = translatedTexts[item.index] || item.source;

    if (Number.isInteger(item.arrayIndex)) {
      item.document[item.path][item.arrayIndex] = translated;
    } else {
      setValue(item.document, item.path, translated);
    }

    const documentId = getDocumentId(item.document);
    if (!model || !documentId) continue;

    if (!updatesByDocumentId.has(String(documentId))) {
      updatesByDocumentId.set(String(documentId), { documentId, update: {} });
    }

    updatesByDocumentId.get(String(documentId)).update[
      `translations.${language}.${item.cachePath}`
    ] = {
      source: item.source,
      value: translated,
      translatedAt: new Date(),
    };
  }

  if (model && updatesByDocumentId.size) {
    await Promise.all(
      [...updatesByDocumentId.values()].map(({ documentId, update }) =>
        model.updateOne({ _id: documentId }, { $set: update }).catch((error) => {
          console.error("[translation] Failed to cache translated fields", error);
        }),
      ),
    );
  }

  return documents;
};

export const translateDocument = async ({ document, model = null, language = "en", paths = [] }) => {
  if (!document) return document;

  await translateDocuments({ documents: [document], model, language, paths });

  return document;
};
