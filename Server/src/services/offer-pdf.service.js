const PDFDocument = require("pdfkit");

const MARGIN = 54;
const FONT = "Helvetica";
const FONT_BOLD = "Helvetica-Bold";
const BODY = 10.5;

const slugify = (value) =>
  String(value || "offer")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "offer";

const decodeEntities = (text) =>
  text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

const contentWidth = (doc) => doc.page.width - MARGIN * 2;

const formatLetterDate = (value = new Date()) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Not specified";
  }

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

const formatJoiningDate = (value) => {
  if (!value) {
    return "to be mutually agreed";
  }

  return formatLetterDate(value);
};

const formatValidityDate = (value) => {
  if (!value) {
    return "30 days from the date of this letter";
  }

  return formatLetterDate(value);
};

const formatOfficeHours = (start, end) => {
  const toLabel = (time) => {
    const [hourPart, minutePart = "00"] = String(time || "").split(":");
    const hour = Number(hourPart);
    if (Number.isNaN(hour)) {
      return time;
    }

    const normalized = new Date();
    normalized.setHours(hour, Number(minutePart), 0, 0);
    return normalized.toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
    });
  };

  if (!start || !end) {
    return "as per company policy";
  }

  return `${toLabel(start)} to ${toLabel(end)}, Monday to Saturday with one weekly off`;
};

const formatAnnualAmount = (amount, currency = "INR") => {
  if (amount === null || typeof amount === "undefined") {
    return "as discussed";
  }

  const value = Number(amount);
  if (currency === "INR") {
    return `Rs. ${value.toLocaleString("en-IN")}`;
  }

  return `${currency} ${value.toLocaleString("en-US")}`;
};

const formatMonthlyAmount = (amount, currency = "INR") => {
  if (amount === null || typeof amount === "undefined") {
    return "—";
  }

  const value = Math.round(Number(amount) / 12);
  if (currency === "INR") {
    return value.toLocaleString("en-IN");
  }

  return value.toLocaleString("en-US");
};

const firstName = (name = "") => {
  const value = String(name).trim();
  if (!value) {
    return "Candidate";
  }

  return value.split(/\s+/)[0];
};

const extractSupplementaryParagraphs = (html = "") => {
  const normalized = decodeEntities(String(html || "").trim());
  if (!normalized || normalized.length < 40) {
    return [];
  }

  const paragraphs = normalized.includes("</p>")
    ? normalized.split(/<\/p>/i)
    : normalized.split(/\n{2,}/);

  return paragraphs
    .map((chunk) =>
      chunk
        .replace(/^<p[^>]*>/i, "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter(Boolean);
};

const drawSection = (doc, index, title, body) => {
  doc.font(FONT_BOLD).fontSize(BODY).text(`${index}. ${title}`);
  doc.font(FONT).fontSize(BODY).text(body, {
    width: contentWidth(doc),
    lineGap: 3,
    align: "left",
  });
  doc.moveDown(0.55);
};

const drawAnnexureTable = (doc, offer) => {
  const annualBase = Number(offer.salaryAmount || 0);
  const annualBonus = Number(offer.bonusAmount || 0);
  const currency = offer.currency || "INR";
  const moneyUnit = currency === "INR" ? "Rs." : currency;
  const rows = [
    ["Component", `Monthly (${moneyUnit})`, `Annual (${moneyUnit})`],
    ["Base compensation", formatMonthlyAmount(annualBase, currency), annualBase ? annualBase.toLocaleString("en-IN") : "—"],
  ];

  if (annualBonus > 0) {
    rows.push(["Variable / bonus", formatMonthlyAmount(annualBonus, currency), annualBonus.toLocaleString("en-IN")]);
  }

  const totalAnnual = annualBase + annualBonus;
  if (totalAnnual > 0) {
    rows.push([
      "Total cost to company (CTC)",
      formatMonthlyAmount(totalAnnual, currency),
      totalAnnual.toLocaleString("en-IN"),
    ]);
  }

  const tableTop = doc.y;
  const colWidths = [contentWidth(doc) * 0.46, contentWidth(doc) * 0.27, contentWidth(doc) * 0.27];
  const rowHeight = 22;
  const tableHeight = rowHeight * rows.length;

  doc
    .lineWidth(0.75)
    .strokeColor("#D4D4D8")
    .rect(MARGIN, tableTop, contentWidth(doc), tableHeight)
    .stroke();

  let y = tableTop;
  rows.forEach((row, rowIndex) => {
    let x = MARGIN;
    row.forEach((cell, colIndex) => {
      doc
        .moveTo(x, y)
        .lineTo(x, y + rowHeight)
        .stroke();
      if (colIndex < colWidths.length - 1) {
        doc
          .moveTo(x + colWidths[colIndex], y)
          .lineTo(x + colWidths[colIndex], y + rowHeight)
          .stroke();
      }

      const font = rowIndex === 0 || row[0].includes("Total") ? FONT_BOLD : FONT;
      doc
        .font(font)
        .fontSize(9.5)
        .fillColor("#18181B")
        .text(cell, x + 6, y + 6, {
          width: colWidths[colIndex] - 10,
        });

      x += colWidths[colIndex];
    });
    y += rowHeight;
  });

  doc.y = tableTop + tableHeight + 10;
};

const streamOfferPdf = (res, offer) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: MARGIN,
      info: {
        Title: `${offer.title} Offer Letter`,
        Author: offer.companyName || "HireFlow",
        Subject: "Offer of Employment",
      },
    });

    const fileName = `${slugify(offer.candidateName)}-${slugify(offer.title)}-offer-v${offer.version}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);

    doc.on("error", reject);
    doc.on("end", resolve);
    if (typeof res.on === "function") {
      res.on("error", reject);
    }

    doc.pipe(res);

    const companyName = offer.companyName || "HireFlow";
    const candidateName = offer.candidateName || "Candidate";
    const roleTitle = offer.title || offer.jobTitle || "the discussed role";
    const department = offer.department || "the assigned";
    const workLocation = offer.location || "the agreed work location";
    const supplementary = extractSupplementaryParagraphs(offer.letterHtml);

    doc.font(FONT_BOLD).fontSize(12).fillColor("#000000").text(companyName);
    if (workLocation) {
      doc.font(FONT).fontSize(BODY).text(workLocation);
    }

    doc.moveDown(0.6);
    doc.font(FONT).fontSize(BODY).text(`Date: ${formatLetterDate(new Date())}`);
    doc.moveDown(0.9);

    doc.font(FONT).fontSize(BODY).text("To,");
    doc.text(candidateName);
    if (offer.candidateLocation) {
      doc.text(offer.candidateLocation);
    }

    doc.moveDown(0.7);
    doc.font(FONT_BOLD).text(`Subject: Offer of employment as ${roleTitle}`);
    doc.moveDown(0.55);

    doc.font(FONT).text(`Dear ${firstName(candidateName)},`);
    doc.moveDown(0.35);
    doc.text(
      `We are pleased to offer you the role of ${roleTitle} in the ${department} team at ${companyName}. This letter sets out the main terms of our offer.`,
      {
        width: contentWidth(doc),
        lineGap: 3,
      }
    );
    doc.moveDown(0.65);

    drawSection(
      doc,
      1,
      "Role and location",
      `You will work as ${roleTitle} at ${workLocation}, in a full-time capacity. Your reporting manager will be introduced during onboarding.`
    );

    drawSection(doc, 2, "Date of joining", `Your date of joining will be ${formatJoiningDate(offer.startDate)}.`);

    const salaryLine =
      offer.salaryAmount === null || typeof offer.salaryAmount === "undefined"
        ? "Your compensation will be as discussed with the hiring team. The breakup is given in Annexure A."
        : `Your annual cost to company (CTC) will be ${formatAnnualAmount(
            offer.salaryAmount,
            offer.currency
          )}. The breakup is given in Annexure A. Your salary will be paid monthly, after the deductions required by law.`;

    const bonusLine =
      offer.bonusAmount > 0
        ? ` An additional bonus component of ${formatAnnualAmount(
            offer.bonusAmount,
            offer.currency
          )} is included where applicable.`
        : "";

    const equityLine = offer.equity?.trim() ? ` Equity component: ${offer.equity.trim()}.` : "";

    drawSection(doc, 3, "Salary", `${salaryLine}${bonusLine}${equityLine}`);

    drawSection(
      doc,
      4,
      "Probation",
      "You will be on probation as per company policy from your date of joining. When you complete it successfully, we will confirm your employment in writing."
    );

    drawSection(
      doc,
      5,
      "Working hours",
      formatOfficeHours(offer.officeHoursStart, offer.officeHoursEnd)
    );

    drawSection(
      doc,
      6,
      "Notice period",
      "Either you or the company may end your employment by giving 30 days' written notice, or salary in place of the notice period."
    );

    drawSection(
      doc,
      7,
      "Documents",
      "Please bring copies of your educational certificates, your recent payslips, relieving letters from previous employers, your identity proofs, and passport-size photographs on your first day. This offer depends on a satisfactory background check."
    );

    if (supplementary.length > 0) {
      doc.font(FONT_BOLD).fontSize(BODY).text("Additional terms");
      doc.moveDown(0.25);
      supplementary.forEach((paragraph) => {
        doc.font(FONT).fontSize(BODY).text(paragraph, {
          width: contentWidth(doc),
          lineGap: 3,
        });
        doc.moveDown(0.35);
      });
    }

    doc.font(FONT).fontSize(BODY).text(
      `Your full terms of employment will be given in your appointment letter when you join. This offer is valid until ${formatValidityDate(
        offer.expiresAt
      )}. Please sign a copy of this letter and send it back to us to accept it.`,
      {
        width: contentWidth(doc),
        lineGap: 3,
      }
    );
    doc.moveDown(0.6);
    doc.text("We look forward to welcoming you to the team.");
    doc.moveDown(1.2);

    doc.text("Yours sincerely,");
    doc.moveDown(0.35);
    doc.text(`For ${companyName}`);
    doc.moveDown(0.9);
    doc.font(FONT_BOLD).text(offer.signatoryName || "Human Resources");
    doc.font(FONT).text(offer.signatoryTitle || "HR Manager");

    doc.addPage();

    doc.font(FONT_BOLD).fontSize(13).text("Acceptance");
    doc.moveDown(0.45);
    doc.font(FONT).fontSize(BODY).text("I have read this offer and accept it on the terms set out above.");
    doc.moveDown(1);
    doc.text("Signature: ______________________");
    doc.moveDown(0.8);
    doc.text(`Name: ${candidateName}`);
    doc.moveDown(0.8);
    doc.text("Date: ______________________");

    if (offer.salaryAmount !== null && typeof offer.salaryAmount !== "undefined") {
      doc.moveDown(1.2);
      doc.font(FONT_BOLD).fontSize(12).text("Annexure A: Salary breakup");
      doc.moveDown(0.4);
      drawAnnexureTable(doc, offer);
      doc
        .font(FONT)
        .fontSize(9.5)
        .fillColor("#52525B")
        .text(
          "Income tax, professional tax and statutory deductions are applied on the gross salary each month, as required by law.",
          {
            width: contentWidth(doc),
            lineGap: 2,
          }
        );
    }

    doc.end();
  });

module.exports = {
  streamOfferPdf,
};