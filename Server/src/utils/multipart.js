const normalizeMultipartValue = (value) => {
  if (typeof value === "string") {
    return value;
  }

  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0] : "";
  }

  if (value === null || typeof value === "undefined") {
    return "";
  }

  return String(value);
};

const normalizeMultipartBody = (body = {}) =>
  Object.entries(body).reduce((accumulator, [key, value]) => {
    accumulator[key] = normalizeMultipartValue(value);
    return accumulator;
  }, {});

module.exports = {
  normalizeMultipartBody,
  normalizeMultipartValue,
};