# Portfolio của Bella Bui

Web tĩnh, làm từ trang Figma "Chess ver 3". Máy tính lướt ngang, điện thoại lướt dọc.

## Chạy

```
npm install
npm run build     # ra thư mục dist/, đem lên host là chạy
npm run preview   # ra thư mục preview/, cả web trong một file để xem riêng
```

## Có gì ở đâu

- `content/site.json`: email, link mạng xã hội, menu, project nào hiện ở trang đầu, địa chỉ web (`url`) và thư mục gốc (`base`, ví dụ `/portfolio/` nếu web nằm trong thư mục con)
- `content/pages/*.json`: chữ và ảnh của từng trang. `x`, `y`, `w`, `h` là số đo trên khung cao 900 trong Figma, `x` tính từ đầu mỗi phần
- `content/projects.json`: danh sách project, theo đúng thứ tự hiện ra
- `content/alt.json`: mô tả ảnh cho người dùng trình đọc màn hình
- `src/`: giao diện và chuyển động
- `originals/`: ảnh gốc, không để trên GitHub vì nặng, nằm trong thư mục file của project

## Thêm project mới (ví dụ Duong Vu website 2026)

1. Bỏ ảnh gốc vào `originals/duong-vu/` rồi thêm mô tả vào `content/alt.json`.
2. Tạo `content/pages/duong-vu.json` theo mẫu `zip.json`.
3. Thêm một mục vào `content/projects.json`. Để `"hidden": true` nếu chưa muốn hiện.
4. Chạy `npm run images` rồi `npm run build`.

Trang Work, nút project tiếp theo và menu bên trái tự cập nhật.
