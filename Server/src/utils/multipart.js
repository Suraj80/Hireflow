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

const parseJsonArrayField = (value) => {
  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_error) {
      return [];
    }
  }

  return [];
};

const normalizePublicApplyMultipartBody = (body = {}) => {
  const normalized = normalizeMultipartBody(body);
  normalized.skills = parseJsonArrayField(normalized.skills);
  normalized.certifications = parseJsonArrayField(normalized.certifications);
  normalized.languages = parseJsonArrayField(normalized.languages);
  normalized.education = parseJsonArrayField(normalized.education);
  return normalized;
};

module.exports = {
  normalizeMultipartBody,
  normalizeMultipartValue,
  normalizePublicApplyMultipartBody,
};