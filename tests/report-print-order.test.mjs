import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const html=fs.readFileSync(path.join(root,"index.htm"),"utf8");

test("ledger and stockist report print table initializes its dependencies before use",()=>{
  const printRows=html.indexOf("const printRows = rows.map(row => [");
  assert.notEqual(printRows,-1,"print rows builder must exist");
  const optionsDeclaration=html.lastIndexOf("const options = stock ? reportStockTypes : reportLedgerTypes;",printRows);
  const headersDeclaration=html.lastIndexOf("const headers = [t('तारीख'), stock ? t('स्टॉकिस्ट') : t('माध्यम'), t('व्यवहार'), t('तपशील'), t('रक्कम')];",printRows);
  assert.ok(optionsDeclaration>=0,"report options must be declared before print row mapping");
  assert.ok(headersDeclaration>=0,"report headers must be declared before print table creation");
  assert.ok(optionsDeclaration<printRows,"options declaration must precede printRows");
  assert.ok(headersDeclaration<printRows,"headers declaration must precede printRows");
  const printTable=html.indexOf("const printTable = reportTable(headers, printRows, label);",printRows);
  assert.ok(printTable>printRows,"print table must be built after its rows");
  assert.ok(printTable>headersDeclaration,"print table must be built after its headers");
});
