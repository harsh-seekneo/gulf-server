import dotenv from "dotenv";
import fs from "fs/promises";
import path from "path";
import process from "process";

import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";

dotenv.config();

const args = new Set(process.argv.slice(2));
const getArgValue = (name, fallback) => {
  const prefix = `${name}=`;
  const match = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : fallback;
};

const shouldApply = args.has("--apply");
const shouldUpload = args.has("--upload-s3");
const webpQuality = Number(
  getArgValue("--quality", process.env.AD_FALLBACK_WEBP_QUALITY || 88),
);

const sourceBase = path.resolve(
  process.cwd(),
  getArgValue("--source", "public"),
);
const outputBase = path.resolve(
  process.cwd(),
  getArgValue("--output", "public/ui/advertisement-fallbacks"),
);
const reportPath = path.resolve(
  process.cwd(),
  getArgValue("--report", "advertisement-fallback-upload-report.md"),
);

const GROUPS = [
  {
    name: "home-page-banner",
    sourceDirectory: "Redesign website (1)",
    label: "Home page banner",
  },
  {
    name: "listing-banner",
    sourceDirectory: "Redesign website",
    label: "Listing banner",
  },
  {
    name: "small-ad-banner",
    sourceDirectory: "Redesign website (2)",
    label: "Small ad banner",
  },
];

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

const getBucketName = () =>
  process.env.AWS_S3_BUCKET_NAME ||
  process.env.S3_BUCKET_NAME ||
  process.env.AWS_BUCKET_NAME;

const getPublicBaseUrl = () => {
  const configuredBaseUrl = process.env.AWS_S3_PUBLIC_URL?.replace(/\/$/, "");

  if (configuredBaseUrl) return configuredBaseUrl;

  const bucketName = getBucketName();
  const region = process.env.AWS_REGION;

  if (!bucketName || !region) {
    return "";
  }

  return `https://${bucketName}.s3.${region}.amazonaws.com`;
};

const createS3Client = () =>
  new S3Client({
    region: process.env.AWS_REGION,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
  });

const slug = (value = "") =>
  String(value)
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\+/g, " ")
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/\bdesk\b/g, "desktop")
    .replace(/\btab\b/g, "tablet")
    .replace(/\bmob\b/g, "mobile")
    .replace(/\bsmaill\b/g, "small")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const getDevice = (fileName = "") => {
  const normalized = String(fileName).toLowerCase();

  if (/(^|\b|small)(mob|mobile)\s*\d*/.test(normalized)) return "mobile";
  if (/\b(tab|tablet)\s*\d*/.test(normalized)) return "tablet";
  if (/\b(desk|desktop|banner)\s*\d*/.test(normalized)) {
    return "desktop";
  }

  return "desktop";
};

const getVariantSlug = (groupName, fileName = "") => {
  const cleaned = slug(fileName)
    .replace(/home-page|homepage|listing|small|ad|banner|desktop|desk|tablet|tab|mobile|mob|frame/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  if (!cleaned) return `${groupName}-fallback`;

  return /^\d/.test(cleaned) ? `${groupName}-${cleaned}` : cleaned;
};

const walkFiles = async (directory) => {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return walkFiles(fullPath);
      if (!entry.isFile()) return [];
      return IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
        ? [fullPath]
        : [];
    }),
  );

  return files.flat();
};

const getUniqueKey = (usedKeys, key) => {
  if (!usedKeys.has(key)) return key;

  const extension = path.posix.extname(key);
  const base = key.slice(0, -extension.length);
  let index = 2;
  let nextKey = `${base}-${index}${extension}`;

  while (usedKeys.has(nextKey)) {
    index += 1;
    nextKey = `${base}-${index}${extension}`;
  }

  return nextKey;
};

const convertToWebp = async (sourcePath, targetPath) => {
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await sharp(sourcePath)
    .rotate()
    .webp({ quality: webpQuality })
    .toFile(targetPath);
};

const uploadToS3 = async ({ filePath, key }) => {
  const bucket = getBucketName();

  if (!bucket) {
    throw new Error(
      "S3 bucket env is missing. Set AWS_S3_BUCKET_NAME, S3_BUCKET_NAME, or AWS_BUCKET_NAME.",
    );
  }

  const body = await fs.readFile(filePath);

  await createS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: "image/webp",
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
};

const createManifest = async () => {
  const usedKeys = new Set();
  const publicBaseUrl = getPublicBaseUrl();
  const items = [];

  for (const group of GROUPS) {
    const directory = path.join(sourceBase, group.sourceDirectory);
    const files = await walkFiles(directory);

    for (const sourcePath of files.sort()) {
      const fileName = path.basename(sourcePath);
      const device = getDevice(fileName);
      const variant = getVariantSlug(group.name, fileName);
      const key = getUniqueKey(
        usedKeys,
        `ui/advertisement-fallbacks/${group.name}/${device}/${variant}.webp`,
      );
      usedKeys.add(key);

      const targetPath = path.join(outputBase, group.name, device, path.basename(key));
      const metadata = await sharp(sourcePath).metadata();

      items.push({
        group: group.name,
        label: group.label,
        device,
        variant,
        source: sourcePath,
        sourceRelative: path.relative(process.cwd(), sourcePath).replace(/\\/g, "/"),
        target: targetPath,
        key,
        url: publicBaseUrl ? `${publicBaseUrl}/${key}` : key,
        width: metadata.width || null,
        height: metadata.height || null,
      });
    }
  }

  return items;
};

const renderReport = (items) => {
  const lines = [
    "# Advertisement Fallback Upload Report",
    "",
    `Mode: ${shouldApply ? "apply" : "dry-run"}`,
    `Upload S3: ${shouldUpload ? "yes" : "no"}`,
    `Source base: ${sourceBase}`,
    `Output base: ${outputBase}`,
    `WebP quality: ${webpQuality}`,
    `Assets: ${items.length}`,
    "",
    "| Placement | Device | Size | Source | S3 key |",
    "| - | - | - | - | - |",
    ...items.map(
      (item) =>
        `| ${item.label} | ${item.device} | ${item.width || "-"}x${item.height || "-"} | ${item.sourceRelative} | ${item.key} |`,
    ),
    "",
    "## Frontend manifest",
    "",
    "```js",
    "export const ADVERTISEMENT_FALLBACK_BANNERS = {",
    ...GROUPS.flatMap((group) => {
      const groupItems = items.filter((item) => item.group === group.name);
      return [
        `  ${JSON.stringify(group.name)}: {`,
        ...["desktop", "tablet", "mobile"].map((device) => {
          const urls = groupItems
            .filter((item) => item.device === device)
            .map((item) => item.url);
          return `    ${device}: ${JSON.stringify(urls)},`;
        }),
        "  },",
      ];
    }),
    "};",
    "```",
    "",
  ];

  return `${lines.join("\n")}\n`;
};

const main = async () => {
  const items = await createManifest();

  if (shouldApply) {
    for (const item of items) {
      await convertToWebp(item.source, item.target);

      if (shouldUpload) {
        await uploadToS3({ filePath: item.target, key: item.key });
      }
    }
  }

  await fs.writeFile(reportPath, renderReport(items), "utf8");

  console.log(`Advertisement fallback report written: ${reportPath}`);
  console.log(`Prepared ${items.length} fallback banner assets.`);

  if (!shouldApply) {
    console.log("Dry run only. Re-run with --apply to write WebP files.");
  } else if (!shouldUpload) {
    console.log("WebP files written locally. Re-run with --apply --upload-s3 to upload.");
  }
};

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
