// Faux serveur EcoleDirecte pour les tests (données fictives). Port : MOCK_PORT (4011 par défaut).
import http from 'node:http';
const b = (s) => Buffer.from(s).toString('base64');
const SUBJ = [
  ['FRANC','Français','#6366f1','Mme Lefèvre'],['MATHS','Mathématiques','#0ea5e9','M. Martin'],
  ['HG','Histoire-Géographie','#f59e0b','Mme Roy'],['ANG','Anglais LV1','#ec4899','Mrs Clarke'],
  ['ESP','Espagnol LV2','#ef4444','Sra. García'],['SVT','SVT','#22c55e','M. Petit'],
  ['PC','Physique-Chimie','#14b8a6','Mme Dubois'],['EPS','EPS','#84cc16','M. Garnier'],
  ['TECH','Technologie','#a855f7','M. Bernard'],['ARTS','Arts plastiques','#f97316','Mme Moreau'],
];
const grades = {FRANC:[14,12.5,15,13],MATHS:[17,15.5,18,16.5,19],HG:[11,13,12.5],ANG:[16,17.5,15],ESP:[9,11.5,10],SVT:[13,14,15.5],PC:[8.5,10,12],EPS:[15,16],TECH:[14,17],ARTS:[18,16.5]};
let id=1; const notes=[];
for (const [code,lib] of SUBJ) (grades[code]||[]).forEach((v,i)=>{ const d=new Date(2026,8,22+i*17+code.length); notes.push({id:id++,devoir:['Contrôle','Devoir maison','Interrogation','Exposé','Évaluation'][i%5]+' '+(i+1),codePeriode:'A001',codeMatiere:code,libelleMatiere:lib,valeur:String(v).replace('.',','),noteSur:'20',coef:i%3===0?'2':'1',date:d.toISOString().slice(0,10),nonSignificatif:false,moyenneClasse:(v-1.3).toFixed(1).replace('.',',')})});
notes.push({id:id++,devoir:'Rédaction',codePeriode:'A001',codeMatiere:'FRANC',libelleMatiere:'Français',valeur:'Abs',noteSur:'20',coef:'1',date:'2026-12-03',nonSignificatif:false});
const avg=(a)=>a.reduce((x,y)=>x+y,0)/a.length;
const periodes=[{idPeriode:'A001',periode:'1er trimestre',cloture:false,ensembleMatieres:{moyenneGenerale:'14,38',disciplines:SUBJ.map(([c])=>({codeMatiere:c,moyenne:avg(grades[c]).toFixed(2).replace('.',',')}))}},{idPeriode:'A002',periode:'2e trimestre',cloture:false},{idPeriode:'A003',periode:'3e trimestre',cloture:false}];
const iso=(d)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
function edt(debut, fin){ const out=[]; let cid=1; const s=new Date(debut+'T00:00'), e=new Date(fin+'T00:00');
  const slots=[['08:00','09:00'],['09:00','10:00'],['10:15','11:15'],['11:15','12:15'],['13:45','14:45'],['14:45','15:45'],['16:00','17:00']];
  for(let d=new Date(s); d<=e; d.setDate(d.getDate()+1)){ const dow=d.getDay(); if(dow===0||dow===6) continue; const n = dow===3?4:7;
    for(let i=0;i<n;i++){ if(dow!==3 && i===4 && dow%2) continue; const [c,l,col,prof]=SUBJ[(i*3+dow*2)%SUBJ.length]; const day=iso(d);
      out.push({id:cid++,text:l,matiere:l,codeMatiere:c,typeCours:'COURS',start_date:`${day} ${slots[i][0]}`,end_date:`${day} ${slots[i][1]}`,color:col,prof,salle:['B12','A3','Labo 2','Gymnase','C07','CDI'][(i+dow)%6],isAnnule:dow===5&&i===5,isModifie:dow===2&&i===1}); } }
  return out; }
const devoirs={'2026-12-11':[{idDevoir:1,matiere:'Mathématiques',codeMatiere:'MATHS',aFaire:true,donneLe:'2026-12-08',effectue:false,interrogation:false},{idDevoir:2,matiere:'Anglais LV1',codeMatiere:'ANG',aFaire:true,donneLe:'2026-12-07',effectue:true,interrogation:false},{idDevoir:3,matiere:'Histoire-Géographie',codeMatiere:'HG',aFaire:true,donneLe:'2026-12-04',effectue:false,interrogation:true}],
 '2026-12-14':[{idDevoir:4,matiere:'Français',codeMatiere:'FRANC',aFaire:true,donneLe:'2026-12-09',effectue:false,interrogation:false},{idDevoir:5,matiere:'SVT',codeMatiere:'SVT',aFaire:true,donneLe:'2026-12-09',effectue:false,interrogation:false}],
 '2026-12-16':[{idDevoir:6,matiere:'Physique-Chimie',codeMatiere:'PC',aFaire:true,donneLe:'2026-12-10',effectue:false,interrogation:true}]};
const contenus={1:'<p>Exercices 3, 4 et 5 page 112 (fonctions affines).</p>',2:'<p>Learn the irregular verbs list (p. 48).</p>',3:'<p>Réviser le chapitre 4 : <strong>la Révolution industrielle</strong>. Contrôle d\'une heure.</p>',4:'<p>Lire les chapitres 3 et 4 du roman et noter trois citations marquantes.</p>',5:'<p>Terminer le schéma de la cellule.</p>',6:'<p>Contrôle sur les circuits électriques. Revoir la loi d\'Ohm.</p>'};
const msgs=[{id:31,subject:'Sortie au musée jeudi 17 décembre',date:'2026-12-10 08:12',read:false,from:{name:'Mme Lefèvre'}},{id:30,subject:'Réunion parents-professeurs',date:'2026-12-09 17:02',read:false,from:{name:'Vie scolaire'}},{id:29,subject:'Rappel : photos de classe',date:'2026-12-07 10:40',read:true,from:{name:'Administration'}},{id:28,subject:'Résultats du cross',date:'2026-12-03 15:21',read:true,from:{name:'M. Garnier'}},{id:27,subject:'Menu de la cantine – décembre',date:'2026-12-01 09:00',read:true,from:{name:'Intendance'}}];
http.createServer((req,res)=>{ let body=''; req.on('data',c=>body+=c); req.on('end',()=>{
  const u=new URL(req.url,'http://x'), p=u.pathname; let data={}; try{ data=JSON.parse(decodeURIComponent(body.slice(5))) }catch{}
  const send=(o,h={})=>{ res.writeHead(200,{'Content-Type':'application/json','x-token':'tok',...h}); res.end(JSON.stringify(o)); };
  if(p==='/v3/login.awp'&&u.searchParams.get('gtk')){ res.writeHead(200,{'Set-Cookie':'GTK=abc; path=/'}); return res.end(); }
  if(p==='/v3/login.awp') return (data.cn || data.fa?.[0]?.cn==='C') ? send({code:200,token:'tok',data:{accounts:[{id:9,typeCompte:'1',prenom:'Claire',nom:'Durand',nomEtablissement:'Collège Les Oliviers',profile:{eleves:[{id:11,prenom:'Léo',nom:'Durand',classe:{libelle:'4e B'}},{id:12,prenom:'Zoé',nom:'Durand',classe:{libelle:'6e A'}}]}}]}}) : send({code:250,data:{}},{'2fa-token':'t'});
  if(p==='/v3/connexion/doubleauth.awp') return u.searchParams.get('verbe')==='get' ? send({code:200,data:{question:b('Quel est votre code postal de résidence ?'),propositions:['06530','06650','06370','94100','06250','06140','83440','06560'].map(b)}},{'2fa-token':'t'}) : send({code:200,data:{cn:'C',cv:'V'}},{'2fa-token':'t'});
  if(p.endsWith('/viescolaire.awp')) return send({code:200,data:{absencesRetards:[{id:1,idEleve:11,typeElement:'Absence',date:'2026-12-03',displayDate:'le jeudi 3 décembre de 08:00 à 12:00',libelle:'1 demi-journée',motif:'',justifie:false,justifieEd:true},{id:2,typeElement:'Retard',date:'2026-11-20',displayDate:'le vendredi 20 novembre à 08:10',libelle:'10 minutes',motif:'Bus',justifie:true}],sanctionsEncouragements:[{id:3,typeElement:'Punition',date:'2026-11-12',libelle:'RETENUE',motif:'Bavardages',par:'M. Martin',dateDeroulement:'mercredi 18 novembre<BR>de 13:00 à 14:00'}],parametrage:{sanctionsVisible:true,encouragementsVisible:true,justificationEnLigne:false}}});
  if(p.endsWith('/eleveCarnetCorrespondance.awp')) return send({code:200,data:{correspondances:[],suivis:[]}});
  if(p==='/v3/familledocuments.awp') return send({code:200,data:{factures:[{id:71,libelle:'Facture novembre',date:'2026-12-01',type:'Doc'}],notes:[{id:72,libelle:'Bulletin T1',idEleve:11,date:'2026-12-20',type:'Note'},{id:73,libelle:'Bulletin T1 Zoé',idEleve:12,date:'2026-12-20',type:'Note'}],viescolaire:[],administratifs:[{id:74,libelle:'Règlement intérieur',date:'2026-09-01',type:'Doc'}],listesPiecesAVerser:{}}});
  if(p==='/v3/telechargement.awp'){ if(u.searchParams.get('fichierId')==='999') return send({code:404,message:'Fichier introuvable'}); res.writeHead(200,{'Content-Type':'application/pdf','x-token':'tok'}); return res.end(Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3 binaire\n','latin1')); }
  if(p.endsWith('/timelineAccueilCommun.awp')) return send({code:200,data:{evenements:[],postits:[{id:1,type:'info',contenu:b('<p>Collège fermé <b>vendredi</b> pour formation.</p>'),dateCreation:'08/12/2026',dateDebut:'08/12/2026',dateFin:'12/12/2026',auteur:{civilite:'M.',prenom:'Paul',nom:'Durand'}}]}});
  if(p.endsWith('/manuelsNumeriques.awp')) return send({code:200,data:[{libelle:'Maths 4e',url:'https://example.org',editeur:'Ed',disciplines:['Maths']}]});
  if(p==='/v3/edforms.awp') return send({code:200,data:[]});
  if(p==='/v3/menusRestaurationScolaire.awp') return send({code:200,data:[{semaine:50,doc:[{libelle:'Menu semaine 50',id:88}]}]});
  if(p.endsWith('/espacestravail.awp')) return send({code:403,message:'Accès refusé'});
  if(p.startsWith('/v3/cloud/')) return send({code:403,message:'Accès refusé'});
  if(p.endsWith('/notes.awp')) return send({code:200,data:{periodes,notes}});
  if(p.includes('emploidutemps')) return send({code:200,data:edt(data.dateDebut,data.dateFin)});
  let m=p.match(/cahierdetexte\/(\d{4}-\d{2}-\d{2})\.awp/); if(m) return send({code:200,data:{date:m[1],matieres:(devoirs[m[1]]||[]).map(d=>({id:d.idDevoir,matiere:d.matiere,codeMatiere:d.codeMatiere,nomProf:SUBJ.find(s=>s[0]===d.codeMatiere)[3],aFaire:{idDevoir:d.idDevoir,contenu:b(contenus[d.idDevoir]),effectue:d.effectue}}))}});
  if(p.includes('cahierdetexte')) return send({code:200,data:devoirs});
  m=p.match(/messages\/(\d+)\.awp/); if(m){ const x=msgs.find(y=>y.id==m[1]); return send({code:200,data:{...x,content:b('<p>Bonjour,</p><p>Je vous informe que la classe de 4e B se rendra au musée d\'art moderne le <strong>jeudi 17 décembre</strong>. Le départ est prévu à 8 h 30 devant le collège, retour vers 16 h.</p><p>Merci de prévoir un pique-nique.</p><p>Cordialement,<br>Mme Lefèvre</p>')}}); }
  if(p.includes('messages')) return send({code:200,data:{messages:{received:msgs}}});
  send({code:404,message:'?'});
});}).listen(Number(process.env.MOCK_PORT || 4011));
