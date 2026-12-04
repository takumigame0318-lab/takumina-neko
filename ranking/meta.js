export const boards={'coin-hunter':'Coin Hunter','pyramid-easy':'ピラミッド：やさしい','pyramid-normal':'ピラミッド：ふつう','pyramid-hard':'ピラミッド：むずかしい',pinball:'ネコピンボール','paw-block':'肉球ブロックパズル'};
export const maze=b=>b.startsWith('pyramid-');
export const fmt=(b,s)=>maze(b)?`${Math.floor(s/60000)}:${String(Math.floor(s/1000)%60).padStart(2,'0')}.${String(s%1000).padStart(3,'0')}`:`${s.toLocaleString()} pt`;
