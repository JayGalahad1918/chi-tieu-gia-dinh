# Bot Telegram cho Sổ thu chi

Nhắn cho bot như ghi chú, khoản thu chi tự vào tab **Thu chi** của app:

```
Bạn:  sáng nay cà phê 30k
Bot:  ✅ Đã ghi
      ☕ −30.000đ · Cà phê · Cà phê · hôm nay
      Tháng 12/2026: chi 3.240.000đ · thu 15.000.000đ
      [🏷 Đổi mục] [🗑 Xoá]
```

- Một tin nhiều khoản: `hôm qua đổ xăng 80k với ăn trưa 45k`
- Khoản thu: `nhận lương 15tr`, `+500k bạn trả nợ`
- Số tiền: `30k`, `1tr2`, `2 củ`, `2 trăm rưỡi`, `59.000`
- Ngày: `hôm qua`, `thứ 2`, `5/12`, `ngày 3`
- Lệnh: `/baocao` (tháng này), `/baocao 11` (tháng 11), `/homnay`, `/xoa` (xoá khoản vừa ghi)
- Bấm **Đổi mục** để sửa danh mục. Bot nhớ lại cho lần sau, app cũng dùng chung trí nhớ này.
- Nhắc ghi sổ lúc **12h, 18h, 22h**: mỗi mốc chỉ nhắc nếu từ mốc trước tới giờ chưa ghi khoản nào (ghi bằng app hay bot đều tính). Có nút *Hôm nay không chi thêm* để tắt nhắc cho hết ngày. Đổi giờ bằng `REMIND_HOURS` trong `wrangler.toml`, tắt hẳn bằng `REMIND = "0"`.

Bot đọc tin bằng bộ luật trong `sotc/parse.js` (miễn phí, dùng chung với app). Câu nào đọc không chắc thì hỏi **Gemini** nếu bạn có đặt key. Gemini lỗi hoặc hết lượt thì bot vẫn ghi theo bộ luật.

## Cài đặt không cần Terminal (khuyên dùng)

Cách này nối Cloudflare thẳng với repo GitHub: mỗi lần code bot được đẩy lên, Cloudflare tự cài lại. Đổi máy không ảnh hưởng gì.

1. Telegram: nhắn **@BotFather** → `/newbot` → đặt tên, lưu lại **token**.
2. Dashboard Cloudflare → **Workers & Pages → Create → Import a repository** → chọn `chi-tieu-gia-dinh`, **root directory** điền `bot`, deploy.
3. Worker vừa tạo → **Settings → Variables and Secrets**, thêm (chọn kiểu Secret):
   - `TELEGRAM_TOKEN`: token ở bước 1
   - `WEBHOOK_SECRET`: tự đặt một chuỗi dài, chỉ chữ và số
   - `DATABASE_URL`: chuỗi Neon (trong app: Sổ thu chi → ⚙ → Sao chép chuỗi Neon)
   - `GEMINI_API_KEY`: tuỳ chọn, lấy ở [Google AI Studio](https://aistudio.google.com/apikey)
4. Mở `https://chi-tieu-gia-dinh.<tên-bạn>.workers.dev/setup?key=<WEBHOOK_SECRET>`, thấy `✅ Đã nối bot` là xong.
5. Nhắn `/start` cho bot để lấy **Chat ID**, thêm biến `ALLOWED_CHAT_IDS` = Chat ID đó (nhiều người thì cách nhau dấu phẩy). Từ giờ chỉ bạn dùng được bot.

## Cài đặt bằng Terminal (cách khác)

Cần: tài khoản Cloudflare (miễn phí), Node.js 18 trở lên, app đã kết nối Neon.

### 1. Tạo bot trên Telegram
Nhắn cho **@BotFather** → `/newbot` → đặt tên → nhận **token** dạng `123456:ABC-...`.

### 2. Lấy key Gemini (tuỳ chọn)
Vào [Google AI Studio](https://aistudio.google.com/apikey) → **Create API key**. Bản miễn phí đủ cho sổ thu chi cá nhân.
Lưu ý: dữ liệu gửi qua bản miễn phí có thể được Google dùng để cải thiện sản phẩm. Không ghi số tài khoản hay thông tin nhạy cảm vào bot.

### 3. Cài và đặt khoá bí mật
```bash
cd bot
npm install
npx wrangler login

npx wrangler secret put TELEGRAM_TOKEN    # dán token ở bước 1
npx wrangler secret put WEBHOOK_SECRET    # tự đặt một chuỗi dài, chỉ chữ và số, vd: a8Kq2xP0...
npx wrangler secret put DATABASE_URL      # chuỗi kết nối Neon, giống chuỗi đã dán trong app
npx wrangler secret put GEMINI_API_KEY    # key ở bước 2 (bỏ qua nếu không dùng)
```
Các khoá này chỉ nằm trên Cloudflare, không nằm trong code hay trên GitHub.

### 4. Đưa bot lên
```bash
npx wrangler deploy
```
Wrangler in ra địa chỉ dạng `https://chi-tieu-gia-dinh.<tên-bạn>.workers.dev`.

### 5. Nối bot với Telegram
Mở trên trình duyệt (thay đúng địa chỉ và WEBHOOK_SECRET):
```
https://chi-tieu-gia-dinh.<tên-bạn>.workers.dev/setup?key=<WEBHOOK_SECRET>
```
Thấy `✅ Đã nối bot với Telegram` là xong. Bước này cũng tạo bảng `so_thu_chi` trên Neon nếu chưa có.

### 6. Khoá bot cho riêng bạn
Nhắn bất kỳ gì cho bot, bot trả lời **Chat ID** của bạn. Đặt nó làm biến:
```bash
npx wrangler secret put ALLOWED_CHAT_IDS   # dán Chat ID
``` Từ giờ chỉ bạn ghi được vào sổ. Muốn thêm người (vd: dùng chung trong nhóm gia đình) thì thêm ID, cách nhau dấu phẩy.

## Dữ liệu
- Bảng `so_thu_chi`: mỗi khoản một dòng (ngày, loại thu/chi, số tiền, danh mục, ghi chú, nguồn `app` / `telegram` / `tien-phong`).
- Bảng `so_thu_chi_hoc`: từ khoá bạn đã dạy, vd `banh trang tron → an-uong`.
- Không đụng tới bảng `chi_tieu_nha` của phần chia tiền phòng.

## Đổi model Gemini
Sửa `GEMINI_MODEL` trong `wrangler.toml`. Mặc định `gemini-flash-lite-latest` luôn trỏ tới bản Flash-Lite mới nhất. Muốn đọc câu khó tốt hơn thì dùng `gemini-flash-latest`.
