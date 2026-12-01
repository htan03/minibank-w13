# MiniBank API v1: kiểm thử API, hiệu năng và bảo mật (Tuần 13)

API REST của MiniBank (đặc tả MiniBank v1.0), môi trường kiểm thử, chạy trên máy của bạn. Không cần cài thư viện để chạy API.

## Cài đặt (một lần)

1. Node.js bản LTS (nodejs.org), VS Code (đã cài từ Tuần 11).
2. Postman: tải ứng dụng ở postman.com/downloads, đăng nhập bằng tài khoản miễn phí (mỗi người một tài khoản).
3. k6: mở Terminal và chạy `brew install k6` (cần Homebrew; máy Windows xem grafana.com/docs/k6, mục Install).
4. Mở thư mục này trong VS Code, mở Terminal (View > Terminal) và chạy `npm install` (cài Newman).

## Chạy API

```
npm start
```

Để nguyên cửa sổ Terminal này (Ctrl+C để dừng). Kiểm tra: mở http://localhost:3000/api/health trên trình duyệt, thấy `"status": "UP"`.
Mỗi lần khởi động lại, dữ liệu trở về Phụ lục B của đặc tả. Có thể reset bất cứ lúc nào bằng `POST /api/test/reset`.

## Các lệnh (mở thêm một Terminal thứ hai)

| Lệnh | Việc làm |
|---|---|
| `npm run test:api` | Chạy Postman collection bằng Newman |
| `k6 run k6/smoke.js` | Smoke test: 1 người dùng ảo, 5 lượt |
| `k6 run k6/load.js` | Load test (Bài 4, file do nhóm viết) |

Trong Postman: File > Import, chọn `postman/MiniBank_W13.postman_collection.json` (collection mẫu) và `docs/openapi.json` (đặc tả API, Postman tạo sẵn các request mẫu).

## Đặc tả API (tóm tắt; đầy đủ ở docs/openapi.json)

Base URL: `http://localhost:3000/api`. Mọi body là JSON. Mọi endpoint, trừ `/login`, `/health` và `/test/*`, cần header `Authorization: Bearer <token>`; thiếu token, token sai hoặc phiên quá 5 phút không thao tác: `401`, mã E003.

| Method, đường dẫn | Việc làm | Thành công | Lỗi |
|---|---|---|---|
| `POST /login` `{username, password}` | Đăng nhập (REQ-01, 02) | 200 `{token, customerId, name}` | 401 E001; 423 E002 |
| `POST /logout` | Đăng xuất | 204 | 401 |
| `GET /me` | Khách hàng đang đăng nhập; số điện thoại chỉ hiện 3 số cuối, số căn cước chỉ hiện 4 số cuối (NFR-08) | 200 | 401 |
| `GET /accounts` | Các tài khoản của tôi, hạn mức còn lại (REQ-04, 05) | 200 `{accounts, remainingDailyLimit}` | 401 |
| `GET /accounts/{number}` | Một tài khoản của tôi | 200 | 404 E104 (không có, hoặc của khách hàng khác) |
| `POST /transfers` `{fromAccount, bank, toAccount, amount, content}` | Lập lệnh chuyển Draft (REQ-07) | 201 | 400 `{errors: [{field, code, message}]}`; 403 |
| `GET /transfers`, `GET /transfers/{id}` | 10 lệnh gần nhất; một lệnh của tôi | 200 | 404 |
| `POST /transfers/{id}/submit` | Gửi OTP (REQ-10) | 200 `Waiting OTP` | 503 E112; 409 |
| `POST /transfers/{id}/confirm` `{otp}` | Xác nhận OTP; OTP thử nghiệm: 123456 | 200 `Completed`, `newBalance` | 400 E107, E108, E109, E102, E103; 504 E110; 409 |
| `POST /transfers/{id}/cancel` | Hủy lệnh Draft hoặc Waiting OTP (REQ-11) | 200 | 409 |
| `POST /test/reset` | Đưa dữ liệu về Phụ lục B | 200 | |
| `POST /test/sms` `{on: false}` | Tắt SMS gateway (E112) | 200 | |
| `POST /test/next-day` | Đẩy đồng hồ sang 00:00:00 ngày mai | 200 | |

`amount` là số nguyên (VND) từ 1 đến 50,000,000. `bank`: MiniBank (mặc định), Vietcombank, Techcombank, ACB, BIDV.

## Dữ liệu kiểm thử (Phụ lục B)

| Khách hàng | Username / password | Tài khoản | Số dư |
|---|---|---|---|
| C01 | customer01 / MiniBank01 | 1000000001 | 10,000,000 |
| C02 | customer02 / MiniBank02 | 0123456789; 1000000002 | 100,000,000; 500,000,000 |
| C03 | customer03 / MiniBank03 | 1000000003; 1000000009 (Closed) | 1,000,000; 0 |
| C04 | customer04 / MiniBank04 | 1000000004 (đã chuyển 45,000,000 hôm nay) | 80,000,000 |
| C05 | customer05 / MiniBank05 (Locked) | 1000000005 | 5,000,000 |
| C06 | customer06 / MiniBank06 | 1000000006 | 30,000,000 |

Tài khoản ở ngân hàng khác: Phụ lục B.4 (ví dụ ACB 12345678; BIDV 999999999 luôn không phản hồi, E110 sau 5 giây).

## Lưu ý

- Cổng 3000 đã bị dùng: chạy `PORT=4000 npm start` và đổi biến `baseUrl` trong Postman.
- Chỉ kiểm thử, quét bảo mật trên MiniBank chạy ở máy mình (localhost) hoặc hệ thống của nhóm.
