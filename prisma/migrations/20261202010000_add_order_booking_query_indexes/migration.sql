-- CreateIndex
CREATE INDEX `DonGiaoDich_trangThai_ngayTao_idx` ON `DonGiaoDich`(`trangThai`, `ngayTao`);

-- CreateIndex
CREATE INDEX `DonGiaoDich_soDienThoaiKhachHang_ngayTao_idx` ON `DonGiaoDich`(`soDienThoaiKhachHang`, `ngayTao`);

-- CreateIndex
CREATE INDEX `PhieuDatVe_trangThai_idx` ON `PhieuDatVe`(`trangThai`);
