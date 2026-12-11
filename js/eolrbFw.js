// EOLRb: r・R・f を使うと r・R・F より短く揃うケースの最短手順(QSTM)。最初の AUF は手数に数えない(ユーザー指定 2026-12-12)。
// 形式: ケース番号: [手数, [aT, 手順...], ...]。aT = コーナーが揃うまで U を何回回すかがこの値の形から、AUF なしで回す手順。
// 問題の形(a)からは、先に U を (a - aT) mod 4 回(AUF)回してから手順を回す。手順は同じ手数のものを最大 40 個。
// 完成形: F 込みと同じ + DL エッジと L・R センターも元どおり。
export const EOLRB_FW = {
164:[8,[1,"f R f M' f' R' f' M'"]],
344:[8,[3,"f R' f M f' R f' M"]],
349:[9,[0,"f' U f M' f' U' f U M'"]],
548:[8,[1,"f R' f M' f' R f' M'"]],
728:[8,[3,"f R f M f' R' f' M"]],
734:[9,[2,"f U' f' M' f U f' U' M'"]],
1051:[7,[3,"f U' f' M' f U f'","f' U f M' f' U' f"]],
1151:[9,[1,"M f R f M' f' R' f' M","M f R' f M' f' R f' M"]],
1192:[8,[3,"f R' f M' f' R f' M'"]],
1256:[8,[3,"f R f M' f' R' f' M'"]],
1484:[8,[3,"M' f U' f M f' U f'","M' f' U f' M f U' f"]],
1496:[8,[3,"M' f U' f' M' f U f'","M' f' U f M' f' U' f","f R f' M' f R' f' M'","f R' f' M' f R f' M'"]],
1751:[7,[1,"f U' f' M' f U f'","f' U f M' f' U' f"]],
1892:[8,[1,"M f U' f M' f' U f'","M f' U f' M' f U' f"]],
1896:[9,[0,"f U' f' M f U f' U M"],[2,"f' U f M f' U' f U' M"]],
1940:[8,[1,"f R f M f' R' f' M"]],
1949:[9,[0,"f U' f' M' f U f' U' M'"]],
2004:[8,[1,"f R' f M f' R f' M"]],
2014:[9,[2,"f' U f M' f' U' f U M'"]],
2060:[8,[1,"M' f U' f M f' U f'","M' f' U f' M f U' f"]],
2068:[8,[1,"M' f U' f' M' f U f'","M' f' U f M' f' U' f","f R f' M' f R' f' M'","f R' f' M' f R f' M'"]],
2175:[9,[3,"M f R f M' f' R' f' M","M f R' f M' f' R f' M"]],
2212:[9,[0,"f' U f M f' U' f U' M"],[2,"f U' f' M f U f' U M"]],
2216:[8,[3,"M f U' f M' f' U f'","M f' U f' M' f U' f"]]
};
