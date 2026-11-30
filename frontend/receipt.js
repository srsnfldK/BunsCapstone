// Receipt Scanner page (R7)
// Flow: add a receipt -> read the text -> review items -> confirm.
// No backend or database calls: nothing is saved until R8 is built.

import { readReceiptText } from "./receiptReader.js";
import {
    parseReceipt,
    checkTotals,
    formatMoney,
    toCSV,
    toText
} from "./receiptParser.js";

// ---------- File rules (NF2: images only) ----------
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/bmp", "image/gif"];
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp|bmp|gif)$/i;

// ---------- Page elements ----------
const $ = (id) => document.getElementById(id);

const steps = {
    add: $("step-add"),
    read: $("step-read"),
    review: $("step-review"),
    done: $("step-done")
};

const fileInput = $("receipt-file");
const dropZone = $("drop-zone");
const addError = $("add-error");
const pasteArea = $("paste-area");
const pasteText = $("receipt-text");
const preview = $("receipt-preview");
const readStatus = $("read-status");
const readProgress = $("read-progress");
const reviewBody = $("review-body");
const reviewError = $("review-error");
const totalCheck = $("total-check");
const doneBody = $("done-body");
const copyStatus = $("copy-status");

// The receipt being worked on: parser result, items edited in the table
let receipt = null;
let confirmedItems = [];
let previewUrl = null;

// ---------- Helpers ----------
function showStep(...names) {
    Object.entries(steps).forEach(([name, element]) => {
        element.hidden = !names.includes(name);
    });
}

function showError(element, message) {
    element.textContent = message;
    element.hidden = !message;
}

// Returns an error message, or "" if the file is OK
export function validateFile(file) {
    if (!file) {
        return "Choose a receipt photo first.";
    }

    const typeOk = ALLOWED_TYPES.includes(file.type) ||
        (!file.type && ALLOWED_EXTENSIONS.test(file.name));

    if (!typeOk) {
        return `"${file.name}" isn't a supported image. Use a JPG, PNG, WEBP, BMP or GIF photo.`;
    }

    if (file.size > MAX_BYTES) {
        const mb = (file.size / 1024 / 1024).toFixed(1);
        return `This photo is ${mb} MB. The limit is 10 MB.`;
    }

    if (file.size === 0) {
        return "This file is empty.";
    }

    return "";
}

// ---------- Step 1 -> 2: read a photo ----------
async function scanImage(file) {
    showError(addError, "");

    const problem = validateFile(file);

    if (problem) {
        showError(addError, problem);
        return;
    }

    if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
    }

    previewUrl = URL.createObjectURL(file);
    preview.src = previewUrl;
    preview.hidden = false;

    readStatus.textContent = "Starting...";
    readProgress.value = 0;
    showStep("read");

    try {
        const text = await readReceiptText(file, (step, fraction) => {
            readStatus.textContent = step;
            readProgress.value = fraction;
        });

        showReview(text);
    } catch (error) {
        console.error("Error reading receipt:", error);
        showStep("add");
        showError(addError, error.message || "Something went wrong reading this receipt.");
    } finally {
        fileInput.value = "";
    }
}

// ---------- Step 3: review ----------
function showReview(text) {
    receipt = parseReceipt(text);

    $("raw-text").textContent = text.trim() || "(No text was found.)";
    $("fact-store").textContent = receipt.store || "—";
    $("fact-date").textContent = receipt.date || "—";
    $("fact-count").textContent = receipt.items.length;
    $("fact-total").textContent = formatMoney(receipt.total);

    renderTotalCheck();
    renderReviewTable();
    showError(reviewError, "");
    showStep("review");
}

function renderTotalCheck() {
    const totals = checkTotals(receipt);

    if (receipt.items.length === 0) {
        totalCheck.className = "rs-check rs-check-warn";
        totalCheck.textContent =
            "No items were found. Try a clearer, flatter photo, or paste the text instead.";
    } else if (totals.matches === true) {
        totalCheck.className = "rs-check rs-check-ok";
        totalCheck.textContent =
            `Items add up to ${formatMoney(totals.itemsCents)}, matching the receipt. Every line was read.`;
    } else if (totals.matches === false) {
        totalCheck.className = "rs-check rs-check-warn";
        totalCheck.textContent =
            `Items add up to ${formatMoney(totals.itemsCents)}, but the receipt says ` +
            `${formatMoney(totals.receiptCents)}. A line may have been misread, so check the raw text below.`;
    } else {
        totalCheck.className = "rs-check rs-check-info";
        totalCheck.textContent =
            `Items add up to ${formatMoney(totals.itemsCents)}. No receipt total was found to compare with.`;
    }
}

function cell(child) {
    const td = document.createElement("td");

    if (typeof child === "string") {
        td.textContent = child;
    } else {
        td.appendChild(child);
    }

    return td;
}

function input(type, value, label, onChange) {
    const element = document.createElement("input");
    element.type = type;
    element.value = value;
    element.setAttribute("aria-label", label);
    element.addEventListener("input", () => onChange(element));
    return element;
}

function renderReviewTable() {
    reviewBody.replaceChildren();

    receipt.items.forEach((item) => {
        const row = document.createElement("tr");
        row.classList.toggle("rs-off", !item.include);

        const keep = document.createElement("input");
        keep.type = "checkbox";
        keep.checked = item.include;
        keep.setAttribute("aria-label", `Keep ${item.name}`);
        keep.addEventListener("change", () => {
            item.include = keep.checked;
            row.classList.toggle("rs-off", !item.include);
        });

        const name = input("text", item.name, "Item name", (el) => {
            item.name = el.value;
        });

        const quantity = input("number", item.quantity, `Quantity of ${item.name}`, (el) => {
            item.quantity = el.value === "" ? NaN : Number(el.value);
        });
        quantity.min = "0";
        quantity.step = "any";

        const unit = input("text", item.unit, `Unit of ${item.name}`, (el) => {
            item.unit = el.value;
        });

        const tag = document.createElement("span");
        tag.className = item.ingredient ? "rs-tag" : "rs-tag rs-tag-none";
        tag.textContent = item.ingredient || "Not an ingredient";

        row.append(
            cell(keep),
            cell(name),
            cell(quantity),
            cell(unit),
            cell(formatMoney(item.priceCents)),
            cell(tag)
        );

        reviewBody.appendChild(row);
    });
}

// ---------- Step 4: confirm ----------
function confirmItems() {
    const chosen = receipt.items.filter((item) => item.include);

    if (chosen.length === 0) {
        showError(reviewError, "Check at least one item to keep.");
        return;
    }

    const bad = chosen.find(
        (item) => !item.name.trim() || !Number.isFinite(item.quantity) || item.quantity <= 0 || !item.unit.trim()
    );

    if (bad) {
        showError(reviewError, `"${bad.name || "An item"}" needs a name, a quantity above 0 and a unit.`);
        return;
    }

    showError(reviewError, "");

    confirmedItems = chosen.map((item) => ({
        ...item,
        name: item.name.trim(),
        unit: item.unit.trim()
    }));

    doneBody.replaceChildren();

    confirmedItems.forEach((item) => {
        const row = document.createElement("tr");
        row.append(
            cell(item.name),
            cell(`${item.quantity} ${item.unit}`),
            cell(formatMoney(item.priceCents)),
            cell(item.ingredient || "—")
        );
        doneBody.appendChild(row);
    });

    const spent = confirmedItems.reduce((sum, item) => sum + item.priceCents, 0);
    $("done-summary").textContent =
        `${confirmedItems.length} item(s) confirmed, ${formatMoney(spent)} in total` +
        (receipt.store ? ` from ${receipt.store}.` : ".");

    copyStatus.textContent = "";
    showStep("done");
}

async function copyItems() {
    try {
        await navigator.clipboard.writeText(toText(confirmedItems, receipt));
        copyStatus.textContent = "Copied!";
    } catch (error) {
        console.error("Copy failed:", error);
        copyStatus.textContent = "Couldn't copy. Select the table and copy it by hand.";
    }
}

function downloadCSV() {
    const blob = new Blob([toCSV(confirmedItems)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const date = (receipt.date || "receipt").replace(/[^0-9a-z-]/gi, "-");

    link.href = url;
    link.download = `receipt-items-${date}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

function startOver() {
    receipt = null;
    confirmedItems = [];
    pasteText.value = "";
    pasteArea.hidden = true;
    preview.hidden = true;
    showError(addError, "");
    showStep("add");
}

// ---------- Events ----------
fileInput.addEventListener("change", () => scanImage(fileInput.files[0]));

["dragenter", "dragover"].forEach((name) => {
    dropZone.addEventListener(name, (event) => {
        event.preventDefault();
        dropZone.classList.add("rs-drop-active");
    });
});

["dragleave", "drop"].forEach((name) => {
    dropZone.addEventListener(name, () => dropZone.classList.remove("rs-drop-active"));
});

dropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    scanImage(event.dataTransfer.files[0]);
});

$("use-sample").addEventListener("click", async () => {
    showError(addError, "");

    try {
        const response = await fetch("/sample-receipt.png");

        if (!response.ok) {
            throw new Error(`HTTP error: ${response.status}`);
        }

        const blob = await response.blob();
        await scanImage(new File([blob], "sample-receipt.png", { type: "image/png" }));
    } catch (error) {
        console.error("Error loading sample:", error);
        showError(addError, "The sample receipt couldn't be loaded.");
    }
});

$("show-paste").addEventListener("click", () => {
    pasteArea.hidden = !pasteArea.hidden;

    if (!pasteArea.hidden) {
        pasteText.focus();
    }
});

$("read-pasted").addEventListener("click", () => {
    if (!pasteText.value.trim()) {
        showError(addError, "Paste or type the receipt text first.");
        return;
    }

    showError(addError, "");
    preview.hidden = true;
    showReview(pasteText.value);
});

$("confirm-items").addEventListener("click", confirmItems);
$("start-over").addEventListener("click", startOver);
$("scan-another").addEventListener("click", startOver);
$("copy-items").addEventListener("click", copyItems);
$("download-csv").addEventListener("click", downloadCSV);
