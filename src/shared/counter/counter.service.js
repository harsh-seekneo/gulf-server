import Counter from "./counter.model.js";

/**
 * Returns the next atomic sequence number for a given key.
 *
 * Example:
 * getNextSequence("USER")    => 1
 * getNextSequence("USER")    => 2
 * getNextSequence("ORDER")   => 1
 */
export const getNextSequence = async (
  key
) => {
  const normalizedKey = String(key || "")
    .trim()
    .toUpperCase();

  if (!normalizedKey) {
    throw new Error(
      "Counter key is required"
    );
  }

  const counter = await Counter.findOneAndUpdate(
    {
      key: normalizedKey,
    },
    {
      $inc: {
        sequence: 1,
      },
    },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
    }
  ).lean();

  return counter.sequence;
};

/**
 * Returns the current sequence without incrementing it.
 */
export const getCurrentSequence = async (
  key
) => {
  const normalizedKey = String(key || "")
    .trim()
    .toUpperCase();

  if (!normalizedKey) {
    throw new Error(
      "Counter key is required"
    );
  }

  const counter = await Counter.findOne({
    key: normalizedKey,
  })
    .select("sequence")
    .lean();

  return counter?.sequence || 0;
};

/**
 * Creates or updates a counter sequence.
 *
 * Mainly useful for migration or initial setup.
 * Avoid using this in normal create flows.
 */
export const setCounterSequence = async (
  key,
  sequence
) => {
  const normalizedKey = String(key || "")
    .trim()
    .toUpperCase();

  const normalizedSequence =
    Number(sequence);

  if (!normalizedKey) {
    throw new Error(
      "Counter key is required"
    );
  }

  if (
    !Number.isInteger(normalizedSequence) ||
    normalizedSequence < 0
  ) {
    throw new Error(
      "Counter sequence must be a non-negative integer"
    );
  }

  const counter = await Counter.findOneAndUpdate(
    {
      key: normalizedKey,
    },
    {
      $set: {
        sequence: normalizedSequence,
      },
    },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
    }
  ).lean();

  return counter.sequence;
};