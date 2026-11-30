// TC-1007: Receipt parser turns receipt text into the right items
// Run from the project folder with: node --test frontend/tests/

import test from "node:test";
import assert from "node:assert";
import {
    parseReceipt,
    parseItemText,
    matchIngredient,
    checkTotals,
    toCSV,
    toText
} from "../receiptParser.js";

// The same text as the sample receipt image (frontend/sample-receipt.png)
const SAMPLE = `
GREENLEAF BAKERY SUPPLY
123 Sample St, Gainesville
SAMPLE RECEIPT - FOR TESTING
11/28/2026 09:41 AM
ALL PURPOSE FLOUR 25LB        18.99
GRANULATED SUGAR 10LB          9.49
BUTTER UNSALTED 1LB
  4 @ 3.99                    15.96
LARGE EGGS 18CT                5.29
BLUEBERRIES 12OZ               4.99
VANILLA EXTRACT 4OZ            7.99
PAPER TOWELS 6PK               8.49
SUBTOTAL                      71.20
TAX                            0.59
TOTAL                         71.79
VISA ****1234                 71.79
THANK YOU!
`;

const byName = (items, name) => items.find((item) => item.name === name);

test("finds the store and date", () => {
    const result = parseReceipt(SAMPLE);

    assert.strictEqual(result.store, "GREENLEAF BAKERY SUPPLY");
    assert.strictEqual(result.date, "11/28/2026");
});

test("finds all 7 items and skips totals, tax and payment", () => {
    const result = parseReceipt(SAMPLE);

    assert.strictEqual(result.items.length, 7);
    assert.strictEqual(result.skipped.length, 4); // subtotal, tax, total, visa
    assert.ok(result.items.every((item) => !/total|tax|visa/i.test(item.name)));
});

test("reads subtotal, tax and total", () => {
    const result = parseReceipt(SAMPLE);

    assert.strictEqual(result.subtotal, 7120);
    assert.strictEqual(result.tax, 59);
    assert.strictEqual(result.total, 7179);
});

test("pulls sizes out of names", () => {
    const items = parseReceipt(SAMPLE).items;

    const flour = byName(items, "All Purpose Flour");
    assert.strictEqual(flour.quantity, 25);
    assert.strictEqual(flour.unit, "lb");
    assert.strictEqual(flour.priceCents, 1899);

    const eggs = byName(items, "Large Eggs");
    assert.strictEqual(eggs.quantity, 18);
    assert.strictEqual(eggs.unit, "ct");
});

test("joins a name line with its '4 @ 3.99' line below", () => {
    const butter = byName(parseReceipt(SAMPLE).items, "Butter Unsalted");

    assert.ok(butter, "butter item should exist");
    assert.strictEqual(butter.quantity, 4); // 4 packs x 1 lb
    assert.strictEqual(butter.unit, "lb");
    assert.strictEqual(butter.priceCents, 1596);
});

test("tags bakery ingredients and leaves other items unchecked", () => {
    const items = parseReceipt(SAMPLE).items;

    assert.strictEqual(byName(items, "All Purpose Flour").ingredient, "Flour");
    assert.strictEqual(byName(items, "Vanilla Extract").ingredient, "Vanilla");
    assert.strictEqual(byName(items, "Blueberries").ingredient, "Blueberries");

    const towels = byName(items, "Paper Towels");
    assert.strictEqual(towels.ingredient, null);
    assert.strictEqual(towels.include, false);
});

test("items add up to the subtotal", () => {
    const totals = checkTotals(parseReceipt(SAMPLE));

    assert.strictEqual(totals.itemsCents, 7120);
    assert.strictEqual(totals.matches, true);
});

test("flags when items don't add up (a line was misread)", () => {
    const text = SAMPLE.replace("9.49", "9.40");
    const totals = checkTotals(parseReceipt(text));

    assert.strictEqual(totals.matches, false);
});

test("handles weighed items like '1.52 lb @ 0.59 /lb'", () => {
    const item = parseReceipt("STORE\nBANANAS 1.52 lb @ 0.59 /lb   0.90").items[0];

    assert.strictEqual(item.name, "Bananas");
    assert.strictEqual(item.quantity, 1.52);
    assert.strictEqual(item.unit, "lb");
});

test("handles OCR quirks: '$', comma decimals and tax flags", () => {
    const items = parseReceipt("STORE\nCAKE FLOUR 5LB $6,49 F\nCOCOA POWDER 8OZ 4.29 T").items;

    assert.strictEqual(items[0].priceCents, 649);
    assert.strictEqual(items[0].ingredient, "Flour");
    assert.strictEqual(items[1].priceCents, 429);
    assert.strictEqual(items[1].ingredient, "Cocoa");
});

test("fixes OCR reading '12OZ' as '120Z' (letter O as zero)", () => {
    const item = parseReceipt("STORE\nBLUEBERRIES 120Z 4.99").items[0];

    assert.strictEqual(item.name, "Blueberries");
    assert.strictEqual(item.quantity, 12);
    assert.strictEqual(item.unit, "oz");
});

test("fixes OCR reading '25LB' as '25L8' (B as eight)", () => {
    const item = parseReceipt("STORE\nALL PURPOSE FLOUR 25L8 18.99").items[0];

    assert.strictEqual(item.name, "All Purpose Flour");
    assert.strictEqual(item.quantity, 25);
    assert.strictEqual(item.unit, "lb");
});

test("ignores coupons and negative lines", () => {
    const result = parseReceipt("STORE\nSUGAR 4LB 3.99\nSTORE COUPON -1.00");

    assert.strictEqual(result.items.length, 1);
    assert.strictEqual(result.skipped.length, 1);
});

test("prefers the longest match ('baking soda', not just 'soda')", () => {
    assert.strictEqual(matchIngredient("Arm Baking Soda"), "Baking Soda");
    assert.strictEqual(matchIngredient("Salted Butter"), "Butter");
    assert.strictEqual(matchIngredient("Aluminum Foil"), null);
});

test("leading pack counts like '2 X SUGAR 4LB' multiply the size", () => {
    const parsed = parseItemText("2 X SUGAR 4LB");

    assert.strictEqual(parsed.name, "Sugar");
    assert.strictEqual(parsed.quantity, 8);
    assert.strictEqual(parsed.unit, "lb");
});

test("empty or junk text gives no items instead of crashing", () => {
    assert.strictEqual(parseReceipt("").items.length, 0);
    assert.strictEqual(parseReceipt(null).items.length, 0);
    assert.strictEqual(parseReceipt("~~ ### ...").items.length, 0);
});

test("exports CSV and text for confirmed items", () => {
    const result = parseReceipt(SAMPLE);
    const chosen = result.items.filter((item) => item.include);

    const csv = toCSV(chosen).split("\n");
    assert.strictEqual(csv[0], "Item,Quantity,Unit,Price,Ingredient");
    assert.strictEqual(csv[1], "All Purpose Flour,25,lb,18.99,Flour");
    assert.strictEqual(csv.length, 7); // header + 6 ingredients (no paper towels)

    const text = toText(chosen, result);
    assert.match(text, /Store: GREENLEAF BAKERY SUPPLY/);
    assert.match(text, /- Large Eggs: 18 ct \(\$5\.29\)/);
});
