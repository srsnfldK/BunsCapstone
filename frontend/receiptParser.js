// Receipt parser for PantrySync (R7)
// Turns the text read from a receipt photo into a list of items.
// Pure logic: no page code, no backend, no database, so it can be tested
// on its own and moved to the backend later without changes.

// ---------- Bakery ingredient keywords ----------
// Each ingredient lists words (or common receipt abbreviations) that point to it.
export const INGREDIENT_KEYWORDS = [
    { name: "Flour", words: ["flour", "flr"] },
    { name: "Sugar", words: ["sugar", "sgr"] },
    { name: "Butter", words: ["butter", "btr"] },
    { name: "Eggs", words: ["eggs", "egg"] },
    { name: "Milk", words: ["milk"] },
    { name: "Yeast", words: ["yeast"] },
    { name: "Salt", words: ["salt"] },
    { name: "Vanilla", words: ["vanilla", "vanl"] },
    { name: "Baking Soda", words: ["baking soda", "bkg soda", "bak soda"] },
    { name: "Baking Powder", words: ["baking powder", "bkg pwdr", "bkg powder", "bak pwd"] },
    { name: "Cocoa", words: ["cocoa"] },
    { name: "Chocolate", words: ["chocolate", "choc"] },
    { name: "Cream", words: ["cream"] },
    { name: "Blueberries", words: ["blueberries", "blueberry", "blubry"] },
    { name: "Cinnamon", words: ["cinnamon", "cinn"] },
    { name: "Oil", words: ["oil"] },
    { name: "Honey", words: ["honey"] }
];

// Lines that are not items (totals, tax, payment, etc.)
const SKIP_WORDS = /\b(sub\s*-?\s*total|total|tax|change|cash|visa|mastercard|master\s*card|amex|discover|debit|credit|card|balance|tender|payment|paid|amount\s+due|saving|savings|saved|coupon|discount|tip|rounding|refund)\b/i;

// A price at the end of a line, e.g. "18.99", "$18.99", "18,99", "18.99 T"
const PRICE_AT_END = /(-?\$?\s?\d{1,5}[.,]\d{2})\s*[A-Z*]{0,2}\s*$/;

// A size inside a name, e.g. "25LB", "12 OZ", "18CT", "6PK"
const SIZE = /\b(\d+(?:\.\d+)?)\s*(lbs?|oz|kg|g|ct|dz|doz|gal|qt|l|ml|pk)\b/i;

// A pack count and unit price, e.g. "4 @ 3.99" or "1.52 lb @ 2.99"
const QTY_AT = /(\d+(?:\.\d+)?)\s*(lbs?|oz|kg|g)?\s*@\s*\$?\d+(?:[.,]\d+)?/i;

// A date like 11/28/2026, 11-28-26
const DATE = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/;

const UNIT_NAMES = {
    lb: "lb", lbs: "lb", oz: "oz", kg: "kg", g: "g",
    ct: "ct", dz: "dz", doz: "dz", gal: "gal", qt: "qt",
    l: "L", ml: "ml", pk: "pk"
};

function toCents(priceText) {
    const cleaned = priceText.replace(/[$\s]/g, "").replace(",", ".");
    return Math.round(Number(cleaned) * 100);
}

function hasLetters(text) {
    return /[a-z]{2,}/i.test(text);
}

function titleCase(text) {
    return text
        .toLowerCase()
        .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

// Which bakery ingredient (if any) does this item name point to?
export function matchIngredient(name) {
    const lower = ` ${name.toLowerCase()} `;
    let best = null;

    INGREDIENT_KEYWORDS.forEach((ingredient) => {
        ingredient.words.forEach((word) => {
            const pattern = new RegExp(`[^a-z]${word.replace(/ /g, "\\s+")}`);

            // Prefer the longest matching word ("baking soda" over "soda")
            if (pattern.test(lower) && (!best || word.length > best.length)) {
                best = { name: ingredient.name, length: word.length };
            }
        });
    });

    return best ? best.name : null;
}

// Work out quantity, unit and a clean name from an item's text
export function parseItemText(text) {
    // Common OCR misreads, fixed first:
    // the letter O in "12OZ" read as a zero ("120Z"), and B in "25LB" read as 8 ("25L8")
    let label = text
        .replace(/(\d)0Z\b/gi, "$1OZ")
        .replace(/(\d)\s?L8\b/gi, "$1LB");
    let packCount = 1;
    let sizeAmount = null;
    let unit = null;

    const qtyAt = label.match(QTY_AT);

    if (qtyAt) {
        packCount = Number(qtyAt[1]);

        if (qtyAt[2]) {
            // Weighed item, e.g. "1.52 lb @ 2.99"
            sizeAmount = Number(qtyAt[1]);
            unit = UNIT_NAMES[qtyAt[2].toLowerCase()];
            packCount = 1;
        }

        label = label.replace(qtyAt[0], " ");
    }

    const size = label.match(SIZE);

    if (size && sizeAmount === null) {
        sizeAmount = Number(size[1]);
        unit = UNIT_NAMES[size[2].toLowerCase()];
        label = label.replace(size[0], " ");
    }

    // Leading pack count, e.g. "2 X BUTTER" or "2 BUTTER"
    const leading = label.match(/^\s*(\d+)\s*(?:x\s+)?(?=[a-z])/i);

    if (leading && !qtyAt) {
        packCount = Number(leading[1]);
        label = label.replace(leading[0], " ");
    }

    const name = titleCase(
        label
            .replace(/\/\s*(lbs?|oz|kg|g)\b/gi, " ") // per-unit price marks like "/lb"
            .replace(/\b\d{5,}\b/g, " ")       // item codes / barcodes
            .replace(/[^a-z0-9 &'-]/gi, " ")   // stray symbols from the photo
            .replace(/\s+/g, " ")
            .trim()
    );

    const quantity = sizeAmount === null
        ? packCount
        : Math.round(packCount * sizeAmount * 100) / 100;

    return {
        name,
        quantity,
        unit: unit || "each"
    };
}

// Main function: receipt text in, store/date/items/totals out
export function parseReceipt(text) {
    const lines = String(text || "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);

    const result = {
        store: null,
        date: null,
        items: [],
        skipped: [],
        subtotal: null,
        tax: null,
        total: null
    };

    let pendingName = null; // a name line whose price is on the next line

    lines.forEach((line) => {
        if (!result.date) {
            const date = line.match(DATE);

            if (date) {
                result.date = date[0];
            }
        }

        const priceMatch = line.match(PRICE_AT_END);

        // Lines without a price: store name, address, or an item name
        // whose quantity and price are on the next line
        if (!priceMatch) {
            if (!result.store && hasLetters(line) && !DATE.test(line)) {
                result.store = line;
            } else if (hasLetters(line) && !SKIP_WORDS.test(line) && !DATE.test(line)) {
                pendingName = line;
            }

            return;
        }

        const cents = toCents(priceMatch[1]);
        const label = line.slice(0, priceMatch.index).trim();

        // Totals, tax, payment, discounts
        if (SKIP_WORDS.test(label) || cents < 0) {
            if (/sub\s*-?\s*total/i.test(label)) {
                result.subtotal = cents;
            } else if (/\btax\b/i.test(label)) {
                result.tax = cents;
            } else if (/^(grand\s+)?total\b|amount\s+due|balance\s+due/i.test(label) && result.total === null) {
                result.total = cents;
            }

            result.skipped.push(line);
            pendingName = null;
            return;
        }

        // "4 @ 3.99   15.96" with the name on the line before
        const itemText = hasLetters(label.replace(QTY_AT, ""))
            ? label
            : `${pendingName || "Unknown item"} ${label}`;

        pendingName = null;

        const parsed = parseItemText(itemText);

        if (!parsed.name) {
            result.skipped.push(line);
            return;
        }

        const ingredient = matchIngredient(parsed.name);

        result.items.push({
            id: result.items.length + 1,
            raw: line,
            name: parsed.name,
            quantity: parsed.quantity,
            unit: parsed.unit,
            priceCents: cents,
            ingredient,
            include: ingredient !== null
        });
    });

    return result;
}

// Do the items add up to the receipt's subtotal (or total minus tax)?
export function checkTotals(result) {
    const itemsCents = result.items.reduce((sum, item) => sum + item.priceCents, 0);

    let receiptCents = null;

    if (result.subtotal !== null) {
        receiptCents = result.subtotal;
    } else if (result.total !== null) {
        receiptCents = result.total - (result.tax || 0);
    }

    return {
        itemsCents,
        receiptCents,
        matches: receiptCents === null ? null : itemsCents === receiptCents
    };
}

export function formatMoney(cents) {
    if (cents === null || cents === undefined) {
        return "—";
    }

    return `$${(cents / 100).toFixed(2)}`;
}

// Confirmed items as CSV (opens in Excel)
export function toCSV(items) {
    const escape = (value) => {
        const text = String(value ?? "");
        return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };

    const rows = [["Item", "Quantity", "Unit", "Price", "Ingredient"]];

    items.forEach((item) => {
        rows.push([
            item.name,
            item.quantity,
            item.unit,
            (item.priceCents / 100).toFixed(2),
            item.ingredient || ""
        ]);
    });

    return rows.map((row) => row.map(escape).join(",")).join("\n");
}

// Confirmed items as plain text (for copy and paste)
export function toText(items, meta = {}) {
    const header = [
        "Receipt items",
        meta.store ? `Store: ${meta.store}` : null,
        meta.date ? `Date: ${meta.date}` : null
    ].filter(Boolean);

    const lines = items.map(
        (item) => `- ${item.name}: ${item.quantity} ${item.unit} (${formatMoney(item.priceCents)})`
    );

    return [...header, ...lines].join("\n");
}
