# Cờ Tỷ Phú — Sa Bàn Voxel 2.5D & Góc Nhìn Thứ Nhất

Trò chơi **Cờ Tỷ Phú** dựng bằng **TypeScript thuần + Canvas 2D + Web Audio tổng hợp** (0 runtime dependency, toàn bộ hình ảnh voxel, địa hình, ánh sáng và âm thanh sinh 100% bằng code).

## Tính năng nổi bật
- **2 chế độ camera chuyển đổi tức thì (`Phím V` hoặc nút `🎥 GÓC THỨ 1 / 🗺 VỀ SA BÀN`)**:
  - **Sa bàn Voxel 2.5D** (sprite-stacking, xoay góc 90°, bóng đổ chéo, quân cờ mờ 28% xuyên qua tòa nhà).
  - **Góc nhìn thứ nhất 3D (First-Person View)** ngồi từ đầu xe nhìn dọc con phố, kéo chuột/chạm xoay đầu 360°, biển chỉ dẫn tên phố 3D và chạm trực tiếp mặt đường để xem sổ đỏ.
- **5 Quốc gia & phong cảnh voxel riêng biệt**: Việt Nam · Hàn Quốc · Nhật Bản · Mỹ · Trung Quốc (4 vùng cảnh quan mỗi nước, vật thể biểu tượng cả trong sân giữa lẫn viền ngoài bản đồ).
- **Tùy biến trận đấu**:
  - **2 đến 6 người chơi** (tùy chọn Người chơi chung máy hoặc AI có tính cách riêng).
  - **Mở rộng địa điểm**: từ 40 ô chuẩn lên +10, +20, +30, +40... (đến 120 ô) và chèn tên địa điểm tự đặt.
- **Xúc xắc 2.5D vật lý**: xoay đa trục đủ 6 mặt, vệt bay, nảy 2 nhịp có ép dẹt và nằm lại trên đảo đá giữa hồ.
- **Chu kỳ Ngày → Hoàng hôn → Chạng vạng → Đêm**: cửa sổ nhà/khách sạn và đèn đường tự phát sáng về đêm.

## Chạy dự án

```bash
npm install
npm run dev      # Mở dev server
npm test         # Chạy bộ kiểm thử luật chơi & tính tất định
npm run build    # Build bản production vào dist/
```
