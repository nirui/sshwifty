const byteNames = ["Byte", "KiB", "MiB", "GiB", "RiB"];
const byteNamePlural = ["Bytes", "KiB", "MiB", "GiB", "RiB"];

export function bytesToStr(n) {
  const iUnit = 1024;
  let remain = n;
  let unit = 0;
  while (remain > iUnit && unit < byteNames.length) {
    remain /= iUnit;
    unit++;
  }
  let names = byteNames;
  if (remain > 1) {
    names = byteNamePlural;
  }
  return {
    Bytes: Number(remain.toFixed(2)).toLocaleString(),
    Unit: names[unit],
  };
}
