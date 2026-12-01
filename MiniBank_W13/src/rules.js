// MiniBank business rules (SRS v1.0): the same code as functions F1 to F6
// of the white-box exercises in Weeks 9 and 10.

// REQ-06: transfer fee (internal transfers are free).
function transferFee(bank, amount) {
  let fee = 0;
  if (bank !== "MiniBank") {
    if (amount < 10000000) {
      fee = 2000;
    } else if (amount < 50000000) {
      fee = 5000;
    } else {
      fee = 10000;
    }
  }
  return fee;
}

// REQ-08: statement period; dates are day numbers, null = invalid date.
function checkPeriod(from, to, today) {
  if (from === null || to === null) {
    return "E304";
  }
  if (from > today || to > today) {
    return "E302";
  }
  if (from > to) {
    return "E301";
  }
  let days = to - from + 1;
  if (days > 90) {
    return "E303";
  }
  return "OK";
}

// REQ-13: age check; dob and today are objects {y, m, d}.
function checkAge(dob, today, accountType) {
  let age = today.y - dob.y;
  if (today.m < dob.m || (today.m === dob.m && today.d < dob.d)) {
    age = age - 1;
  }
  if (age < 15) {
    return "E402";
  }
  if (accountType === "VIP" && age < 18) {
    return "E403";
  }
  return "OK";
}

// REQ-07: amount text (trimmed); returns amount, -1 (E101), -2 (E102).
function parseAmount(text) {
  let value = 0;
  let digits = 0;
  let i = 0;
  while (i < text.length) {
    if (text[i] !== ",") {
      if (text[i] < "0" || text[i] > "9") {
        return -1;
      }
      value = value * 10 + (text.charCodeAt(i) - 48);
      digits = digits + 1;
    }
    i = i + 1;
  }
  if (digits === 0 || value === 0) {
    return -1;
  }
  if (value > 50000000) {
    return -2;
  }
  return value;
}

// REQ-05: remaining daily limit; times in seconds, 86400 s per day.
function remainingLimit(transfers, customerId, dayStart) {
  let used = 0;
  let i = 0;
  while (i < transfers.length) {
    if (transfers[i].from === customerId &&
        transfers[i].status === "Completed" &&
        transfers[i].time >= dayStart &&
        transfers[i].time < dayStart + 86400) {
      used = used + transfers[i].amount;
    }
    i = i + 1;
  }
  return 50000000 - used;
}

// REQ-01, 02: one login attempt; user = null or {status, fails, password}.
function login(user, password) {
  let result = "E001";
  if (user === null) {
    return result;
  }
  if (user.status === "Locked") {
    return "E002";
  }
  if (password !== user.password) {
    user.fails = user.fails + 1;
    if (user.fails >= 3) {
      user.status = "Locked";
      result = "E002";
    }
  } else {
    user.fails = 0;
    result = "OK";
  }
  return result;
}

module.exports = { transferFee, checkPeriod, checkAge, parseAmount, remainingLimit, login };
