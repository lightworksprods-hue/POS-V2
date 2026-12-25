const crypto = require('crypto');

function createCustomerBarcode() {
  // 201 is reserved for loyalty customers; products use the 200 prefix.
  const base = `201${String(crypto.randomInt(0, 1000000000)).padStart(9, '0')}`;
  const sum = base.split('').reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return `${base}${(10 - (sum % 10)) % 10}`;
}

module.exports = { createCustomerBarcode };
