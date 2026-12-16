/*
 * OTP 연결 주소를 브라우저 안에서 QR 코드로 바꾼다(ISO/IEC 18004).
 * 비밀이 든 주소를 외부 QR 서비스에 보내지 않으려고 직접 그린다.
 * 주소 길이가 정해져 있어 버전 9, 오류 정정 L, 마스크 0 하나만 쓴다.
 */
const SIZE = 53;
const BLOCKS = 2;
const BLOCK_DATA = 116;
const BLOCK_CORRECTION = 30;
const CAPACITY = BLOCKS * BLOCK_DATA;
// 세 모서리의 위치 찾기 무늬와 겹치는 자리는 뺀 정렬 무늬의 중심.
const ALIGNMENT: [number, number][] = [
  [26, 6],
  [6, 26],
  [26, 26],
  [46, 26],
  [26, 46],
  [46, 46],
];
const FINDERS: [number, number][] = [
  [3, 3],
  [SIZE - 4, 3],
  [3, SIZE - 4],
];
const FORMAT_BITS = 0x77c4;
const VERSION_BITS = 0x09a99;

/** 밖에서부터 [행][열]. 참이면 어두운 칸이다. */
export function otpQr(text: string): boolean[][] {
  const { modules, reserved } = fixedPatterns();
  const bits = interleave(dataCodewords(text)).flatMap((byte) =>
    toBits(byte, 8),
  );
  let index = 0;
  for (let right = SIZE - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < SIZE; step++) {
      const y = upward ? SIZE - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (reserved[y]?.[x]) continue;
        const inverted = (x + y) % 2 === 0;
        modules[y]?.splice(x, 1, bits[index++] !== inverted);
      }
    }
  }
  return modules;
}

function toBits(value: number, length: number): boolean[] {
  return Array.from(
    { length },
    (_, index) => ((value >> (length - 1 - index)) & 1) === 1,
  );
}

function dataCodewords(text: string): number[] {
  const bytes = new TextEncoder().encode(text);
  // 바이트 방식 표시 4비트와 길이 8비트, 끝 표시 4비트가 앞뒤에 붙는다.
  if (bytes.length > CAPACITY - 2)
    throw new Error("OTP 연결 주소가 너무 길어요.");
  const words = [0x40 | (bytes.length >> 4)];
  let carry = bytes.length & 15;
  for (const byte of bytes) {
    words.push((carry << 4) | (byte >> 4));
    carry = byte & 15;
  }
  words.push(carry << 4);
  for (let pad = 0xec; words.length < CAPACITY; pad ^= 0xec ^ 0x11)
    words.push(pad);
  return words;
}

function interleave(words: number[]): number[] {
  const blocks = Array.from({ length: BLOCKS }, (_, index) =>
    words.slice(index * BLOCK_DATA, (index + 1) * BLOCK_DATA),
  );
  const corrections = blocks.map(correction);
  const zip = (parts: number[][], length: number) =>
    Array.from({ length }, (_, index) =>
      parts.flatMap((part) => part.slice(index, index + 1)),
    ).flat();
  return [...zip(blocks, BLOCK_DATA), ...zip(corrections, BLOCK_CORRECTION)];
}

/** GF(256)의 곱셈. 법은 QR 규격의 0x11d다. */
function multiply(left: number, right: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >> 7) * 0x11d);
    product ^= ((right >> bit) & 1) * left;
  }
  return product;
}

/** 리드-솔로몬 오류 정정 부호. 생성 다항식은 가장 높은 차수의 1을 뺀 계수다. */
function correction(data: number[]): number[] {
  let generator: number[] = [];
  for (let root = 1, index = 0; index < BLOCK_CORRECTION; index++) {
    const previous = [1, ...generator];
    generator = [...generator, 0].map(
      (value, at) => value ^ multiply(previous[at] ?? 0, root),
    );
    root = multiply(root, 2);
  }
  return data.reduce<number[]>((remainder, byte) => {
    const factor = byte ^ (remainder[0] ?? 0);
    return generator.map(
      (value, at) => (remainder[at + 1] ?? 0) ^ multiply(value, factor),
    );
  }, Array<number>(BLOCK_CORRECTION).fill(0));
}

function fixedPatterns() {
  const grid = () =>
    Array.from({ length: SIZE }, () => Array<boolean>(SIZE).fill(false));
  const modules = grid();
  const reserved = grid();
  const set = (x: number, y: number, dark: boolean) => {
    if (x < 0 || x >= SIZE) return;
    modules[y]?.splice(x, 1, dark);
    reserved[y]?.splice(x, 1, true);
  };
  const square = (
    centerX: number,
    centerY: number,
    radius: number,
    dark: (ring: number) => boolean,
  ) => {
    for (let dy = -radius; dy <= radius; dy++)
      for (let dx = -radius; dx <= radius; dx++)
        set(
          centerX + dx,
          centerY + dy,
          dark(Math.max(Math.abs(dx), Math.abs(dy))),
        );
  };

  for (let index = 0; index < SIZE; index++) {
    set(6, index, index % 2 === 0);
    set(index, 6, index % 2 === 0);
  }
  for (const [x, y] of ALIGNMENT) square(x, y, 2, (ring) => ring !== 1);
  for (const [x, y] of FINDERS)
    square(x, y, 4, (ring) => ring !== 2 && ring !== 4);

  const format = toBits(FORMAT_BITS, 15).reverse();
  format.forEach((dark, bit) => {
    if (bit < 6) set(8, bit, dark);
    else if (bit < 8) set(8, bit + 1, dark);
    else if (bit === 8) set(7, 8, dark);
    else set(14 - bit, 8, dark);
    if (bit < 8) set(SIZE - 1 - bit, 8, dark);
    else set(8, SIZE - 15 + bit, dark);
  });
  set(8, SIZE - 8, true);
  toBits(VERSION_BITS, 18)
    .reverse()
    .forEach((dark, bit) => {
      const far = SIZE - 11 + (bit % 3);
      const near = Math.floor(bit / 3);
      set(far, near, dark);
      set(near, far, dark);
    });
  return { modules, reserved };
}
