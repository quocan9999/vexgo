-- Null retains the cargo-tariff behavior of existing unclassified items.
ALTER TABLE `HangHoa` ADD COLUMN `phanLoaiCuoc` VARCHAR(30) NULL;
