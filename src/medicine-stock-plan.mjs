// Pure, side-effect-free quantity-only stock movement planner.
// No Firestore access, batch/expiry requirements, or inventory writes.
const normalizeName = value => String(value ?? "").trim().normalize("NFKC").toLocaleUpperCase("en-IN").replace(/\s+/g, " ");

function medicineKey(name) {
  return "med-" + Array.from(new TextEncoder().encode(normalizeName(name)))
    .map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export function planMedicineStockMovements(items, kind, sourceBillId) {
  if (!["purchase", "sale", "collection"].includes(kind)) throw new Error("Unsupported BillScan kind");
  if (typeof sourceBillId !== "string" || !sourceBillId.trim()) throw new Error("A stable source bill ID is required");
  if (!Array.isArray(items)) throw new Error("Bill items must be an array");
  if (kind === "collection") return [];
  if (!items.length) throw new Error("Stock-affecting bills require medicine items");

  const grouped = new Map();
  for (const [lineIndex, item] of items.entries()) {
    const name = String(item?.name ?? "").trim();
    if (!name) throw new Error("Every stock line requires a medicine name");

    let units = item.units == null || item.units === "" ? null : Number(item.units);
    if (units == null) {
      const quantity = Number(item.quantity);
      const packFactor = Number(item.packFactor ?? 1);
      const freePacks = Number(item.freePacks ?? 0);
      if (!Number.isFinite(quantity) || quantity <= 0 ||
          !Number.isFinite(packFactor) || packFactor <= 0 ||
          !Number.isFinite(freePacks) || freePacks < 0) {
        throw new Error("Invalid quantity, pack factor or free quantity");
      }
      units = (quantity + freePacks) * packFactor;
    }
    if (!Number.isSafeInteger(units) || units <= 0) {
      throw new Error("Stock units must be a positive whole number");
    }

    const normalizedName = normalizeName(name);
    const key = medicineKey(name);
    const previous = grouped.get(key) ?? {
      medicineKey: key, medicineName: name, normalizedName, units: 0, lineIndexes: [],
    };
    previous.units += units;
    if (!Number.isSafeInteger(previous.units)) throw new Error("Combined stock units exceed the safe integer range");
    previous.lineIndexes.push(lineIndex);
    grouped.set(key, previous);
  }

  const direction = kind === "purchase" ? 1 : -1;
  return [...grouped.values()].map(row => ({
    ...row,
    delta: direction * row.units,
    sourceType: kind === "purchase" ? "billscan-purchase" : "billscan-sale",
    sourceBillId,
    movementId: (kind === "purchase" ? "purchase-" : "sale-") + sourceBillId + "-" + row.medicineKey,
  }));
}
