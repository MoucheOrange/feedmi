import { SimBackend } from '../src/multi/sim';
import { useMulti } from '../src/multi/store';
import { Offline } from '../src/multi/backend';
import * as pick from '../src/multi/pick';
import { isConfirmed, pendingFor, aloneIn } from '../src/multi/types';
import { askBlocks, sharedBlocks } from '../src/multi/shared';
import { countsInWeek } from '../src/model/types';
const ok = (c: boolean, m: string) => { console.log(c ? 'ok  ' : 'ÉCHEC', m); if (!c) process.exitCode = 1; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = pick.getBackend() as SimBackend;
  ok(b.kind === 'sim', 'sans .env : simulation');
  await b.sendCode('mouche@test.fr', 'Mouche');
  const me = await b.verifyCode('mouche@test.fr', '123456');
  ok(/^MOU-\d{4}$/.test(me.friendCode), `compte créé, code ${me.friendCode}`);
  await useMulti.getState().refresh();
  let st = useMulti.getState();
  ok(st.friends.length === 2 && st.friends.find((f) => f.firstName === 'Ludivine')?.iGive === 'close', 'Ludivine (proche) et Karim (simple)');
  const cine = st.sessions.find((s) => s.title === 'Cinéma')!;
  ok(!!cine && !isConfirmed(cine), 'invitation de Ludivine reçue, pas encore confirmée (une seule acceptation)');
  // Répondre : appliqué tout de suite, même avant la réponse du serveur
  useMulti.getState().queue({ k: 'respond', sessionId: cine.id, accept: true });
  ok(useMulti.getState().sessions.find((s) => s.id === cine.id)!.members.find((m) => m.userId === me.id)!.status === 'accepted', 'réponse appliquée tout de suite');
  await wait(50);
  st = useMulti.getState();
  ok(isConfirmed(st.sessions.find((s) => s.id === cine.id)!), 'la séance a lieu (2 acceptations)');
  // Ajout d'Inès par code : elle accepte toute seule
  ok((await b.addByCode('ine-2042')) === 'sent', 'demande envoyée à Inès');
  await wait(3200);
  await useMulti.getState().refresh();
  ok(useMulti.getState().friends.some((f) => f.firstName === 'Inès'), 'Inès a accepté');
  // Invitation : Ludivine accepte, Karim refuse, Inès est signalée occupée
  const sat = cine.date;
  const sid = await b.invite({ title: 'Escalade', date: sat, start: 1140, end: 1260, memberIds: ['ludivine', 'karim', 'ines'] });
  await useMulti.getState().refresh();
  const esc = useMulti.getState().sessions.find((s) => s.id === sid)!;
  ok(esc.members.length === 4 && !isConfirmed(esc), 'Escalade créée, en attente');
  await wait(4300);
  await useMulti.getState().refresh();
  const esc2 = useMulti.getState().sessions.find((s) => s.id === sid)!;
  ok(isConfirmed(esc2) && esc2.members.find((m) => m.userId === 'karim')!.status === 'declined', 'Ludivine et Inès viennent, Karim non');
  // Proposition : les autres répondent oui, l'horaire change
  useMulti.getState().queue({ k: 'propose', sessionId: sid, date: sat, start: 1200, end: 1320 });
  ok(useMulti.getState().sessions.find((s) => s.id === sid)!.proposals.length === 1, 'proposition visible tout de suite');
  {
    const m = useMulti.getState();
    const pair = sharedBlocks(m.sessions, me.id, m.shares).filter((x) => x.shared?.sessionId === sid);
    const main = pair.find((x) => !x.shared?.ghost);
    const other = pair.find((x) => x.shared?.ghost);
    ok(pair.length === 2 && main?.start === 1200 && other?.start === 1140, 'changement en cours : nouvel horaire (le mien) et ancien, tous les deux affichés');
    ok(!!main?.shared?.open && !!other?.shared?.open && main?.shared?.alt?.start === 1140 && other?.shared?.alt?.start === 1200, 'les deux sont reliés et portent un « ? »');
    ok(pair.filter(countsInWeek).length === 1, 'seul le mien compte dans les jauges et les alertes');
  }
  await wait(3500);
  await useMulti.getState().refresh();
  const esc3 = useMulti.getState().sessions.find((s) => s.id === sid)!;
  ok(esc3.start === 1200 && esc3.proposals.length === 0, 'tous d’accord : Escalade passe à 20h');
  // Hors ligne : l'action attend dans la file, puis repart
  const real = b.leave.bind(b);
  (b as any).leave = async () => { throw new Offline(); };
  useMulti.getState().queue({ k: 'leave', sessionId: cine.id });
  await wait(30);
  ok(useMulti.getState().outbox.length === 1 && !useMulti.getState().online, 'hors ligne : l’action reste dans la file');
  ok(useMulti.getState().sessions.find((s) => s.id === cine.id)!.members.find((m) => m.userId === me.id)!.status === 'left', 'et l’écran montre déjà le retrait');
  (b as any).leave = real;
  await useMulti.getState().flush();
  ok(useMulti.getState().outbox.length === 0, 'retour du réseau : la file se vide');
  const c2 = useMulti.getState().sessions.find((s) => s.id === cine.id)!;
  ok(c2.members.find((m) => m.userId === me.id)!.status === 'left', 'retrait enregistré sur le serveur');
  ok(useMulti.getState().notices.length > 0, `${useMulti.getState().notices.length} messages reçus`);
  const n0 = useMulti.getState().notices[0];
  useMulti.getState().queue({ k: 'dismiss', noticeId: n0.id });
  ok(!useMulti.getState().notices.some((n) => n.id === n0.id), 'message écarté');
  // Ami simple : on ne voit que libre/occupé
  const wk = await b.friendWeek('karim', '2020-01-01', '2030-01-01');
  ok(wk.length > 0 && wk.every((x) => !x.title), 'Karim (ami simple) : seulement occupé');
  const wl = await b.friendWeek('ludivine', '2020-01-01', '2030-01-01');
  ok(wl.some((x) => x.title === 'Sport'), 'Ludivine (amie proche) : le détail');
  // Propositions d'un ami proche dans ma semaine
  let bp = useMulti.getState().blockProposals.filter((p) => p.ownerId === me.id);
  ok(bp.length === 1 && bp[0].byName === 'Ludivine' && bp[0].title === 'Footing', 'Ludivine (proche) propose un footing dans ma semaine');
  const ab = askBlocks(useMulti.getState().blockProposals, me.id, []);
  ok(ab.length === 1 && !!ab[0].ask && !countsInWeek(ab[0]), 'affiché avec un « ? », sans compter dans les jauges');
  useMulti.getState().queue({ k: 'answerAsk', id: bp[0].id, accept: true });
  ok(useMulti.getState().blockProposals.length === 0, 'réponse appliquée tout de suite');
  await wait(50);
  await useMulti.getState().refresh();
  ok(useMulti.getState().blockProposals.length === 0, 'proposition réglée sur le serveur');
  let failed = '';
  try {
    await b.proposeBlock({ ownerId: 'karim', date: sat, start: 600, end: 660, title: 'Café' });
  } catch (e) {
    failed = String(e);
  }
  ok(failed.includes('ami proche'), 'chez Karim (ami simple) : impossible de proposer');
  const wl2 = await b.friendWeek('ludivine', '2020-01-01', '2030-01-01');
  const sport = wl2.find((x) => x.title === 'Sport')!;
  await useMulti.getState().refresh();
  const pid = await b.proposeBlock({ ownerId: 'ludivine', targetBlock: sport.id, date: sport.date, start: sport.start + 60, end: sport.end + 60, title: 'Sport' });
  await useMulti.getState().refresh();
  ok(useMulti.getState().blockProposals.some((p) => p.id === pid && p.ownerId === 'ludivine'), 'je propose à Ludivine de déplacer son sport');
  await wait(2700);
  await useMulti.getState().refresh();
  const wl3 = await b.friendWeek('ludivine', '2020-01-01', '2030-01-01');
  ok(!useMulti.getState().blockProposals.some((p) => p.id === pid) && wl3.find((x) => x.id === sport.id)!.start === sport.start + 60, 'Ludivine accepte : son bloc est déplacé');
  ok(useMulti.getState().notices.some((n) => n.text.includes('a accepté ta proposition')), 'et je suis prévenu');
  const pid2 = await b.proposeBlock({ ownerId: 'ludivine', date: sat, start: 480, end: 540, title: 'Café' });
  await useMulti.getState().refresh();
  useMulti.getState().queue({ k: 'withdrawAsk', id: pid2 });
  await wait(50);
  await useMulti.getState().refresh();
  ok(!useMulti.getState().blockProposals.some((p) => p.id === pid2), 'je peux retirer ma proposition');
  console.log(process.exitCode ? 'Des tests échouent' : 'Tous les tests passent');
  process.exit(process.exitCode ?? 0);
})();
