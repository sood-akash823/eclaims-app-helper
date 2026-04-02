import * as pdfjsLib from "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.3.136/build/pdf.min.mjs";

const STORAGE_KEY = "claimmate-state-v1";
const CATEGORIES = [
  "Taxi",
  "Hotel",
  "Food",
  "Flight",
  "Train",
  "Bus",
  "Fuel",
  "Parking",
  "Office Supplies",
  "Internet / Phone",
  "Client Entertainment",
  "Courier",
  "Medical",
  "Miscellaneous",
];

const CATEGORY_KEYWORDS = {
  Taxi: ["taxi", "uber", "ola", "cab", "ride"],
  Hotel: ["hotel", "inn", "stay", "lodging", "resort"],
  Food: ["restaurant", "food", "meal", "cafe", "coffee", "swiggy", "zomato"],
  Flight: ["air", "flight", "boarding", "airport", "indigo", "vistara"],
  Train: ["train", "railway", "irctc", "coach", "platform"],
  Bus: ["bus", "redbus", "volvo", "coach"],
  Fuel: ["fuel", "petrol", "diesel", "pump"],
  Parking: ["parking", "garage", "park fee"],
  "Office Supplies": ["stationery", "office", "supplies", "printer", "paper"],
  "Internet / Phone": ["recharge", "data", "internet", "phone", "mobile", "telecom"],
  "Client Entertainment": ["client", "entertainment", "event", "guest"],
  Courier: ["courier", "shipping", "post", "dispatch"],
  Medical: ["medical", "hospital", "clinic", "pharmacy"],
};

const state = {
  claims: [],
  activePreviewByClaim: {},
  editingDrafts: {},
  saveStatusByItem: {},
};

const claimForm = document.querySelector("#claimForm");
const claimNameInput = document.querySelector("#claimNameInput");
const claimNotesInput = document.querySelector("#claimNotesInput");
const claimSelect = document.querySelector("#claimSelect");
const fileInput = document.querySelector("#fileInput");
const claimsContainer = document.querySelector("#claimsContainer");
const claimsSummary = document.querySelector("#claimsSummary");
const claimsCount = document.querySelector("#claimsCount");
const itemsCount = document.querySelector("#itemsCount");
const grandTotal = document.querySelector("#grandTotal");
const progressBar = document.querySelector("#progressBar");
const progressText = document.querySelector("#progressText");
const claimCardTemplate = document.querySelector("#claimCardTemplate");
const itemRowTemplate = document.querySelector("#itemRowTemplate");

pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.3.136/build/pdf.worker.min.mjs";
hydrateState();

claimForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = claimNameInput.value.trim();
  if (!name) {
    return;
  }

  state.claims.push({
    id: crypto.randomUUID(),
    name,
    notes: claimNotesInput.value.trim(),
    createdAt: new Date().toISOString(),
    items: [],
  });

  claimNameInput.value = "";
  claimNotesInput.value = "";
  render();
  claimSelect.value = state.claims.at(-1).id;
  persistState();
});

fileInput.addEventListener("change", async (event) => {
  const files = Array.from(event.target.files || []);
  const claim = getClaim(claimSelect.value);
  if (!claim || files.length === 0) {
    return;
  }

  progressBar.value = 0;
  progressText.textContent = `Processing ${files.length} file(s)...`;

  for (let index = 0; index < files.length; index += 1) {
    const item = await createClaimItem(files[index]);
    claim.items.push(item);
    progressBar.value = Math.round(((index + 1) / files.length) * 100);
    progressText.textContent = `Processed ${index + 1} of ${files.length}`;
    render();
    persistState();
  }

  fileInput.value = "";
  progressText.textContent = "Finished processing";
});

async function createClaimItem(file) {
  const objectUrl = URL.createObjectURL(file);
  const dataUrl = await readFileAsDataUrl(file);
  let extractedText = "";

  try {
    extractedText = await extractTextFromFile(file);
  } catch (error) {
    console.error("Extraction failed", error);
  }

  const normalizedText = normalizeWhitespace(extractedText);

  return {
    id: crypto.randomUUID(),
    file,
    dataUrl,
    objectUrl,
    fileName: file.name,
    type: file.type.includes("pdf") ? "PDF" : "Image",
    extractedText: normalizedText,
    date: findDate(normalizedText),
    amount: findAmount(normalizedText),
    category: inferCategory(normalizedText),
  };
}

async function extractTextFromFile(file) {
  if (file.type.includes("pdf")) {
    return extractTextFromPdf(file);
  }

  return extractTextFromImage(file);
}

async function extractTextFromImage(file) {
  const result = await Tesseract.recognize(file, "eng");
  return result.data.text || "";
}

async function extractTextFromPdf(file) {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  let text = "";

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    text += ` ${content.items.map((item) => item.str).join(" ")}`;
  }

  if (text.trim()) {
    return text;
  }

  const firstPage = await pdf.getPage(1);
  const viewport = firstPage.getViewport({ scale: 2 });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const context = canvas.getContext("2d");
  await firstPage.render({ canvasContext: context, viewport }).promise;
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return extractTextFromImage(blob);
}

function findDate(text) {
  if (!text) {
    return "";
  }

  const patterns = [
    /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/,
    /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/,
    /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(\d{2,4})\b/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) {
      continue;
    }
    const iso = parseMatchedDate(match);
    if (iso) {
      return iso;
    }
  }

  return "";
}

function parseMatchedDate(match) {
  if (/^[A-Za-z]/.test(match[2] || "")) {
    return toIsoDate(normalizeYear(match[3]), monthFromName(match[2]), Number(match[1]));
  }
  if (match[1].length === 4) {
    return toIsoDate(Number(match[1]), Number(match[2]), Number(match[3]));
  }

  const first = Number(match[1]);
  const second = Number(match[2]);
  const year = normalizeYear(match[3]);
  if (first > 12) {
    return toIsoDate(year, second, first);
  }
  return toIsoDate(year, first, second) || toIsoDate(year, second, first);
}

function normalizeYear(value) {
  const year = Number(value);
  return year < 100 ? 2000 + year : year;
}

function monthFromName(value) {
  const months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  return months[value.toLowerCase().slice(0, 4)] || months[value.toLowerCase().slice(0, 3)];
}

function toIsoDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return "";
  }
  return date.toISOString().slice(0, 10);
}

function findAmount(text) {
  if (!text) {
    return null;
  }

  const fromCurrency = [...text.matchAll(/(?:rs\.?|inr|₹|\$)\s?(\d{1,3}(?:[, ]\d{3})*(?:\.\d{2})|\d+(?:\.\d{2})?)/gi)]
    .map((match) => Number(match[1].replace(/[,\s]/g, "")));
  if (fromCurrency.length) {
    return Math.max(...fromCurrency);
  }

  const fromTotals = [...text.matchAll(/(?:total|grand total|amount|net amount)[^\d]{0,10}(\d{1,3}(?:[, ]\d{3})*(?:\.\d{2})|\d+(?:\.\d{2})?)/gi)]
    .map((match) => Number(match[1].replace(/[,\s]/g, "")));
  if (fromTotals.length) {
    return Math.max(...fromTotals);
  }

  return null;
}

function inferCategory(text) {
  const haystack = text.toLowerCase();
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.some((keyword) => haystack.includes(keyword))) {
      return category;
    }
  }
  return "Miscellaneous";
}

function render() {
  renderClaimSelect();
  renderSummary();
  renderClaims();
  updateHeroMetrics();
}

function renderClaimSelect() {
  if (state.claims.length === 0) {
    claimSelect.innerHTML = `<option value="">Create a claim first</option>`;
    return;
  }

  const currentValue = claimSelect.value;
  claimSelect.innerHTML = state.claims.map((claim) => `<option value="${claim.id}">${escapeHtml(claim.name)}</option>`).join("");
  claimSelect.value = currentValue && getClaim(currentValue) ? currentValue : state.claims[0].id;
}

function renderSummary() {
  if (state.claims.length === 0) {
    claimsSummary.className = "claims-summary empty-state";
    claimsSummary.textContent = "Create your first claim to see totals and export options.";
    return;
  }

  claimsSummary.className = "claims-summary";
  claimsSummary.innerHTML = state.claims.map((claim) => `
    <div class="summary-chip">
      <strong>${escapeHtml(claim.name)}</strong>
      <span>${claim.items.length} item(s)</span>
      <span>Total: ${formatMoney(sumClaim(claim))}</span>
    </div>
  `).join("");
}

function renderClaims() {
  if (state.claims.length === 0) {
    claimsContainer.className = "claims-container empty-state";
    claimsContainer.textContent = "No claims yet. Start by creating a claim and uploading receipts.";
    return;
  }

  claimsContainer.className = "claims-container";
  claimsContainer.innerHTML = "";

  state.claims.forEach((claim) => {
    const fragment = claimCardTemplate.content.cloneNode(true);
    const card = fragment.querySelector(".claim-card");
    const title = fragment.querySelector(".claim-title");
    const meta = fragment.querySelector(".claim-meta");
    const list = fragment.querySelector(".items-list");
    const previewFrame = fragment.querySelector(".preview-frame");

    title.textContent = claim.name;
    meta.textContent = `${claim.items.length} item(s) • ${claim.notes || "No notes"} • Total ${formatMoney(sumClaim(claim))}`;

    if (claim.items.length === 0) {
      list.innerHTML = `<div class="empty-state">No uploaded items in this claim yet.</div>`;
    } else {
      claim.items.forEach((item) => {
        const rowFragment = itemRowTemplate.content.cloneNode(true);
        const row = rowFragment.querySelector(".item-row");
        const fileName = rowFragment.querySelector(".file-name");
        const snippet = rowFragment.querySelector(".item-snippet");
        const dateInput = rowFragment.querySelector(".date-input");
        const amountInput = rowFragment.querySelector(".amount-input");
        const categoryInput = rowFragment.querySelector(".category-input");
        const saveIndicator = rowFragment.querySelector(".save-indicator");
        const editBtn = rowFragment.querySelector(".edit-btn");
        const saveBtn = rowFragment.querySelector(".save-btn");
        const cancelBtn = rowFragment.querySelector(".cancel-btn");
        const previewBtn = rowFragment.querySelector(".preview-btn");
        const removeBtn = rowFragment.querySelector(".remove-btn");
        const draft = getDraftForItem(item);
        const isEditing = Boolean(state.editingDrafts[item.id]);
        const isDirty = isEditing && hasDraftChanges(item, draft);

        row.dataset.itemId = item.id;
        row.classList.toggle("is-editing", isEditing);
        fileName.textContent = item.fileName;
        snippet.textContent = item.extractedText.slice(0, 96) || "No text detected yet";
        dateInput.value = draft.date;
        amountInput.value = draft.amount;
        categoryInput.innerHTML = CATEGORIES.map((category) => `<option value="${category}">${category}</option>`).join("");
        categoryInput.value = draft.category;
        dateInput.disabled = !isEditing;
        amountInput.disabled = !isEditing;
        categoryInput.disabled = !isEditing;
        saveIndicator.textContent = isDirty ? "Unsaved" : (state.saveStatusByItem[item.id] || "");
        saveIndicator.classList.toggle("is-dirty", isDirty);
        editBtn.hidden = isEditing;
        saveBtn.hidden = !isEditing;
        cancelBtn.hidden = !isEditing;

        dateInput.addEventListener("input", (event) => {
          updateItemDraft(item.id, { date: event.target.value });
          renderClaims();
        });

        amountInput.addEventListener("input", (event) => {
          updateItemDraft(item.id, { amount: event.target.value });
          renderClaims();
        });

        categoryInput.addEventListener("change", (event) => {
          updateItemDraft(item.id, { category: event.target.value });
          renderClaims();
        });

        editBtn.addEventListener("click", () => {
          startEditingItem(item);
          renderClaims();
        });

        saveBtn.addEventListener("click", () => {
          saveItemEdits(claim, item);
          render();
        });

        cancelBtn.addEventListener("click", () => {
          cancelItemEdits(item.id);
          renderClaims();
        });

        previewBtn.addEventListener("click", () => {
          state.activePreviewByClaim[claim.id] = item.id;
          renderClaims();
          persistState();
        });

        removeBtn.addEventListener("click", () => {
          claim.items = claim.items.filter((entry) => entry.id !== item.id);
          delete state.editingDrafts[item.id];
          delete state.saveStatusByItem[item.id];
          if (state.activePreviewByClaim[claim.id] === item.id) {
            delete state.activePreviewByClaim[claim.id];
          }
          render();
          persistState();
        });

        row.addEventListener("dragstart", () => row.classList.add("dragging"));
        row.addEventListener("dragend", () => row.classList.remove("dragging"));
        row.addEventListener("dragover", (event) => event.preventDefault());
        row.addEventListener("drop", (event) => {
          event.preventDefault();
          const draggedId = list.querySelector(".dragging")?.dataset.itemId;
          if (!draggedId || draggedId === item.id) {
            return;
          }
          reorderItems(claim, draggedId, item.id);
          render();
          persistState();
        });

        list.appendChild(rowFragment);
      });
    }

    const activeItem = claim.items.find((item) => item.id === state.activePreviewByClaim[claim.id]) || claim.items[0];
    if (activeItem) {
      previewFrame.classList.remove("empty-state");
      previewFrame.innerHTML = activeItem.type === "PDF"
        ? `<iframe title="${escapeHtml(activeItem.fileName)}" src="${activeItem.objectUrl}"></iframe>`
        : `<img alt="${escapeHtml(activeItem.fileName)}" src="${activeItem.objectUrl}">`;
      state.activePreviewByClaim[claim.id] = activeItem.id;
    }

    fragment.querySelector(".sort-btn").addEventListener("click", () => {
      claim.items.sort((left, right) => {
        if (!left.date && !right.date) return 0;
        if (!left.date) return 1;
        if (!right.date) return -1;
        return left.date.localeCompare(right.date);
      });
      render();
      persistState();
    });

    fragment.querySelector(".export-claim-btn").addEventListener("click", () => exportClaimWorkbook(claim));
    fragment.querySelector(".export-files-btn").addEventListener("click", () => exportClaimFiles(claim));

    claimsContainer.appendChild(fragment);
  });
}

function reorderItems(claim, draggedId, targetId) {
  const from = claim.items.findIndex((item) => item.id === draggedId);
  const to = claim.items.findIndex((item) => item.id === targetId);
  if (from === -1 || to === -1) {
    return;
  }
  const [moved] = claim.items.splice(from, 1);
  claim.items.splice(to, 0, moved);
}

function getDraftForItem(item) {
  return state.editingDrafts[item.id] || {
    date: item.date || "",
    amount: item.amount ?? "",
    category: item.category,
  };
}

function startEditingItem(item) {
  state.editingDrafts[item.id] = getDraftForItem(item);
  delete state.saveStatusByItem[item.id];
}

function updateItemDraft(itemId, partialDraft) {
  state.editingDrafts[itemId] = {
    ...state.editingDrafts[itemId],
    ...partialDraft,
  };
}

function hasDraftChanges(item, draft) {
  return (
    (item.date || "") !== draft.date ||
    String(item.amount ?? "") !== String(draft.amount ?? "") ||
    item.category !== draft.category
  );
}

function saveItemEdits(claim, item) {
  const draft = getDraftForItem(item);
  item.date = draft.date;
  item.amount = draft.amount === "" ? null : Number(draft.amount);
  item.category = draft.category;
  delete state.editingDrafts[item.id];
  state.saveStatusByItem[item.id] = "Saved";
  persistState();
  renderSummary();
  updateHeroMetrics();
}

function cancelItemEdits(itemId) {
  delete state.editingDrafts[itemId];
  delete state.saveStatusByItem[itemId];
}

function hydrateState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    render();
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    state.activePreviewByClaim = parsed.activePreviewByClaim || {};
    state.claims = (parsed.claims || []).map((claim) => ({
      ...claim,
      items: (claim.items || []).map((item) => reviveStoredItem(item)),
    }));
  } catch (error) {
    console.error("Failed to restore saved claims", error);
    localStorage.removeItem(STORAGE_KEY);
  }

  render();
}

function persistState() {
  const serializable = {
    activePreviewByClaim: state.activePreviewByClaim,
    claims: state.claims.map((claim) => ({
      id: claim.id,
      name: claim.name,
      notes: claim.notes,
      createdAt: claim.createdAt,
      items: claim.items.map((item) => ({
        id: item.id,
        fileName: item.fileName,
        type: item.type,
        extractedText: item.extractedText,
        date: item.date,
        amount: item.amount,
        category: item.category,
        dataUrl: item.dataUrl,
      })),
    })),
  };

  localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
}

function reviveStoredItem(item) {
  const file = dataUrlToFile(item.dataUrl, item.fileName, mimeTypeForItem(item));
  return {
    ...item,
    file,
    objectUrl: URL.createObjectURL(file),
  };
}

function mimeTypeForItem(item) {
  if (item.type === "PDF") {
    return "application/pdf";
  }

  if (item.fileName.toLowerCase().endsWith(".png")) {
    return "image/png";
  }

  return "image/jpeg";
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function dataUrlToFile(dataUrl, fileName, mimeType) {
  const parts = dataUrl.split(",");
  const byteString = atob(parts[1]);
  const buffer = new Uint8Array(byteString.length);
  for (let index = 0; index < byteString.length; index += 1) {
    buffer[index] = byteString.charCodeAt(index);
  }
  return new File([buffer], fileName, { type: mimeType });
}

function updateHeroMetrics() {
  claimsCount.textContent = String(state.claims.length);
  itemsCount.textContent = String(state.claims.reduce((sum, claim) => sum + claim.items.length, 0));
  grandTotal.textContent = formatMoney(state.claims.reduce((sum, claim) => sum + sumClaim(claim), 0));
}

function exportClaimWorkbook(claim) {
  if (claim.items.length === 0) {
    return;
  }

  downloadWorkbook(
    [{
      name: sanitizeSheetName(claim.name),
      rows: claim.items.map((item, index) => ({
        Order: index + 1,
        Date: item.date || "",
        Amount: item.amount ?? "",
        Category: item.category,
      })),
    }],
    `${slugify(claim.name)}-details.xlsx`,
  );
}

async function exportClaimFiles(claim) {
  if (claim.items.length === 0) {
    return;
  }

  const mergedPdf = await PDFLib.PDFDocument.create();

  for (const item of claim.items) {
    if (item.type === "PDF") {
      const sourcePdf = await PDFLib.PDFDocument.load(await item.file.arrayBuffer());
      const pageIndices = sourcePdf.getPageIndices();
      const copiedPages = await mergedPdf.copyPages(sourcePdf, pageIndices);
      copiedPages.forEach((page) => mergedPdf.addPage(page));
      continue;
    }

    const imageBytes = await item.file.arrayBuffer();
    const isPng = item.file.type === "image/png";
    const embeddedImage = isPng
      ? await mergedPdf.embedPng(imageBytes)
      : await mergedPdf.embedJpg(imageBytes);

    const page = mergedPdf.addPage([embeddedImage.width, embeddedImage.height]);
    page.drawImage(embeddedImage, {
      x: 0,
      y: 0,
      width: embeddedImage.width,
      height: embeddedImage.height,
    });
  }

  const pdfBytes = await mergedPdf.save();
  const blob = new Blob([pdfBytes], { type: "application/pdf" });
  triggerDownload(blob, `${slugify(claim.name)}-merged.pdf`);
}

function downloadWorkbook(sheets, fileName) {
  const workbook = XLSX.utils.book_new();
  sheets.forEach((sheet) => {
    const worksheet = XLSX.utils.json_to_sheet(sheet.rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, sanitizeSheetName(sheet.name));
  });
  XLSX.writeFile(workbook, fileName);
}

function getClaim(id) {
  return state.claims.find((claim) => claim.id === id);
}

function sumClaim(claim) {
  return claim.items.reduce((sum, item) => sum + (item.amount || 0), 0);
}

function formatMoney(value) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value || 0);
}

function normalizeWhitespace(text) {
  return text.replace(/\s+/g, " ").trim();
}

function sanitizeSheetName(name) {
  return name.slice(0, 31).replace(/[\\/*?:[\]]/g, "") || "Sheet1";
}

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "claim";
}

function triggerDownload(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

render();
