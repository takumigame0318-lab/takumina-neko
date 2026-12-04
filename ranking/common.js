import {firebaseConfig,appCheckKey} from './config.js';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth,signInAnonymously} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {initializeAppCheck,ReCaptchaEnterpriseProvider} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app-check.js';
import {getFirestore,doc,getDoc,collection,query,orderBy,limit,getDocs,runTransaction,serverTimestamp,setDoc} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
import {boards,maze,fmt} from './meta.js';
export {boards,maze,fmt};
let connection;
export async function connect(){return connection??=(async()=>{if(!firebaseConfig.projectId||!appCheckKey)throw Error('FirebaseとApp Checkの設定が必要です');const app=initializeApp(firebaseConfig);initializeAppCheck(app,{provider:new ReCaptchaEnterpriseProvider(appCheckKey),isTokenAutoRefreshEnabled:true});const auth=getAuth(app);await auth.authStateReady();if(!auth.currentUser)await signInAnonymously(auth);return {db:getFirestore(app),uid:auth.currentUser.uid};})().catch(e=>{connection=null;throw e;});}
export async function start(b){const {db,uid}=await connect();const id=crypto.randomUUID();const ref=doc(db,'sessions',uid);await setDoc(ref,{board:b,id,started:serverTimestamp(),used:false});return {b,id};}
export async function submit(session,name,score){const {db,uid}=await connect();const sr=doc(db,'sessions',uid),rr=doc(db,'boards',session.b,'scores',uid);return runTransaction(db,async tx=>{const ss=await tx.get(sr),old=await tx.get(rr);if(!ss.exists()||ss.data().id!==session.id||ss.data().used)throw Error('プレイ記録が無効です。もう一度遊んでください');if(old.exists()&&(maze(session.b)?score>=old.data().score:score<=old.data().score))return false;tx.update(sr,{used:true});tx.set(rr,{name,score,sessionId:session.id,updated:serverTimestamp()});return true;});}
export async function ranking(b){const {db}=await connect();const q=query(collection(db,'boards',b,'scores'),orderBy('score',maze(b)?'asc':'desc'),limit(100));return (await getDocs(q)).docs.map(d=>d.data());}
