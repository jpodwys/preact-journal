// Seed data, made to be expensive to change:
//   A      a chain: A1 is typed, every cell below is the one above + 1
//   B, C   a fan-out: C = B * $B$1, so B1 is read by every row
//   D      large range sums, averages and so on, over the whole data block
//   E, F   a total and an average of each row's G:P
//   G..    plain numbers
import { colName } from './formula.js';

const SUMMARIES = ['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT'];
const SUMMARY_COUNT = 40;

export function seed(rows, cols) {
  const texts = new Array(rows * cols).fill('');
  let n = 7;
  const random = () => (n = (n * 48271) % 2147483647) % 1000;
  const last = colName(cols - 1);
  for (let r = 0; r < rows; r++) {
    const row = r + 1, at = c => r * cols + c;
    texts[at(0)] = r ? `=A${r}+1` : '1';
    texts[at(1)] = r ? String(row % 97) : '3';
    texts[at(2)] = `=B${row}*$B$1`;
    texts[at(4)] = `=SUM(G${row}:P${row})`;
    texts[at(5)] = `=ROUND(AVERAGE(G${row}:P${row}),1)`;
    for (let c = 6; c < cols; c++) texts[at(c)] = String(random());
  }
  // D1 sums the whole data block; the rest each summarise one of the first data columns, top to bottom.
  texts[3] = `=SUM(G1:${last}${rows})`;
  for (let k = 1; k < Math.min(SUMMARY_COUNT, rows); k++) {
    const column = colName(6 + (k % 8));
    texts[k * cols + 3] = `=${SUMMARIES[k % SUMMARIES.length]}(${column}1:${column}${rows})`;
  }
  return texts;
}
