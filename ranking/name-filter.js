// 共通ニックネーム検証。変更時は firestore.rules の validName も更新する。
const words = ["fuck", "shit", "bitch", "cunt", "asshole", "kill yourself", "kys", "死ね", "しね", "シネ", "殺す", "ころす", "コロス", "消えろ", "きえろ", "キエロ", "くたばれ", "クタバレ", "ゴミ野郎", "クソ野郎", "ばか", "バカ", "馬鹿", "アホ", "あほ", "ちんこ", "チンコ", "まんこ", "マンコ", "ちんぽ", "チンポ", "セックス", "せっくす", "レイプ", "れいぷ", "ファック", "ふぁっく", "土人", "支那", "ガイジ", "がいじ", "きちがい", "キチガイ"];
export function validateName(raw) {
 const name = String(raw).normalize('NFKC').trim();
 if (!name || name.length > 10) return {error:'ニックネームは1〜10文字で入力してください。'};
 if (!/^[A-Za-z0-9ぁ-ゖァ-ヺー一-龯々〆〇 _・-]+$/u.test(name) || !/[^ _・-]/u.test(name)) return {error:'使用できない文字が含まれています。'};
 const compact = name.toLowerCase().replace(/[ _・-]/g,'');
 if (words.some(w=>compact.includes(w.replace(/ /g,'')))) return {error:'使用できない言葉が含まれています。別の名前を入力してください。'};
 return {name};
}
