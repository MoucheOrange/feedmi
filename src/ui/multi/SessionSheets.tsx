// Inviter des amis sur un de mes blocs, et la fiche d'une séance partagée :
// participants, jauge où elle compte, proposer un autre horaire, répondre à un « ? », me retirer.
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { addDays, dayLabel, dayNum, dayShort, fmtDuration, fmtRange, mondayOf, today, weekDays } from '../../model/time';
import { Block } from '../../model/types';
import { useStore } from '../../model/store';
import { multi, useMulti } from '../../multi/store';
import { myTime } from '../../multi/shared';
import { placeBlock, placeReport, uid } from '../../model/rules';
import { aloneIn, isConfirmed, myMember, pendingFor, Proposal, SharedSession } from '../../multi/types';
import { Btn, Check, Chip, Field, Label, Row, Sheet, Stepper, confirm } from '../common/kit';
import { C, ROUTINE_COLORS, themed } from '../theme';
import { closeSheet, openSheet, say } from '../uiStore';
import { AccountCard } from './AccountCard';

const err = (e: unknown) => say(e instanceof Error ? e.message : String(e));
const when = (d: string, start: number, end: number, sameDay?: boolean) =>
  sameDay ? fmtRange(start, end) : `${dayLabel(d)} · ${fmtRange(start, end)}`;

/* ---------- Inviter des amis sur un de mes blocs ---------- */

export function InviteSheet({ blockId }: { blockId: string }) {
  const profile = useMulti((m) => m.profile);
  const friends = useMulti((m) => m.friends);
  const { blocks, routines } = useStore.getState();
  const b = blocks.find((x) => x.id === blockId);
  const r = b?.routineId ? routines.find((x) => x.id === b.routineId) : null;
  const [title, setTitle] = useState(b?.kind === 'event' ? b.title || 'Événement' : r?.name ?? 'Séance');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  if (!b) return null;
  if (!profile)
    return (
      <Sheet title="Inviter des amis">
        <AccountCard />
      </Sheet>
    );
  const send = async () => {
    if (!picked.length) return say('Choisis au moins un ami');
    setBusy(true);
    try {
      await multi.invite(
        { title: title.trim() || 'Séance', tag: r?.name ?? null, date: b.date, start: b.start, end: b.end, memberIds: picked },
        b.kind === 'session' ? b.routineId ?? null : null,
      );
      // Le bloc devient la séance partagée : il quitte ma semaine perso pour ne pas compter deux fois.
      const st = useStore.getState();
      st.commit(st.blocks.filter((x) => x.id !== b.id));
      closeSheet();
      say(picked.length === 1 ? 'Invitation envoyée' : `${picked.length} invitations envoyées`);
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title="Inviter des amis"
      footer={<Btn label={busy ? 'Envoi…' : picked.length ? `Inviter ${picked.length} ami${picked.length > 1 ? 's' : ''}` : 'Choisis des amis'} onPress={send} disabled={busy || !picked.length} />}
    >
      <Text style={s.body}>
        {dayLabel(b.date).replace(/^./, (c) => c.toUpperCase())} · {fmtRange(b.start, b.end)}. La séance a lieu dès qu’une personne accepte ;
        chacun choisit ensuite dans quelle jauge elle compte.
      </Text>
      <Field label="Titre vu par tes amis" value={title} onChange={setTitle} maxLength={80} />
      <Label>Amis</Label>
      {friends.length ? (
        friends.map((f) => (
          <Check
            key={f.id}
            label={f.firstName}
            sub={f.theyGive === 'close' ? 'Ami proche' : 'Ami simple'}
            on={picked.includes(f.id)}
            onPress={() => setPicked(picked.includes(f.id) ? picked.filter((x) => x !== f.id) : [...picked, f.id])}
          />
        ))
      ) : (
        <Text style={s.body}>Pas encore d’ami : ajoute-en depuis l’onglet Invitations.</Text>
      )}
    </Sheet>
  );
}

/* ---------- Fiche d'une séance partagée ---------- */

export function SharedSheet({ sessionId }: { sessionId: string }) {
  const s0 = useMulti((m) => m.sessions.find((x) => x.id === sessionId));
  const me = useMulti((m) => m.profile?.id);
  const share = useMulti((m) => m.shares[sessionId]);
  const allRoutines = useStore((st) => st.routines);
  const routines = allRoutines.filter((r) => !r.archived);
  const [editing, setEditing] = useState(false);
  if (!s0 || !me) return null;
  const s = s0;
  const mine = myMember(s, me);
  const t = myTime(s, me);
  const asks = pendingFor(s, me);
  const confirmed = isConfirmed(s);
  const queue = useMulti.getState().queue;

  if (mine?.status === 'invited' || mine?.status === 'declined') return <InvitationSheet s={s} me={me} />;

  return (
    <Sheet title={s.title}>
      <Text style={s2.when}>{when(t.date, t.start, t.end)}</Text>
      {t.changed ? (
        <Text style={s2.body}>
          Tu as choisi cet horaire ; il devient celui de tous quand chacun aura répondu. Horaire actuel : {when(s.date, s.start, s.end)}. Les deux restent affichés dans ta semaine, avec un « ? », d’ici là.
        </Text>
      ) : null}
      {!confirmed ? <Text style={s2.body}>En attente : la séance a lieu dès qu’une autre personne accepte.</Text> : null}

      {asks.map((p) => (
        <ProposalBox key={p.id} s={s} p={p} me={me} />
      ))}

      {aloneIn(s, me) ? (
        <View style={s2.alert}>
          <Text style={s2.alertTitle}>Tu restes seul·e</Text>
          <Text style={s2.body}>Les autres se sont retirés. Garde ce créneau pour toi, ou supprime-le.</Text>
          <Row>
            <Btn
              label="Le garder pour moi"
              kind="soft"
              style={{ flex: 1 }}
              onPress={() => {
                const st = useStore.getState();
                st.commit([
                  ...st.blocks,
                  { id: `perso-${s.id}`, date: t.date, start: t.start, end: t.end, kind: share?.routineId ? 'session' : 'event', routineId: share?.routineId ?? null, title: s.title },
                ]);
                queue({ k: 'close', sessionId: s.id });
                closeSheet();
                say('Gardé dans ta semaine');
              }}
            />
            <Btn
              label="Le supprimer"
              kind="danger"
              style={{ flex: 1 }}
              onPress={() => {
                queue({ k: 'close', sessionId: s.id });
                closeSheet();
                say('Séance supprimée');
              }}
            />
          </Row>
        </View>
      ) : null}

      <Label>Participants</Label>
      {s.members.map((m) => (
        <Text key={m.userId} style={s2.member}>
          {m.status === 'accepted' ? '✓' : m.status === 'invited' ? '…' : '✕'} {m.userId === me ? 'Toi' : m.firstName}
          <Text style={s2.memberSub}>
            {m.status === 'invited' ? ' · pas encore répondu' : m.status === 'declined' ? ' · ne vient pas' : m.status === 'left' ? ' · s’est retiré' : ''}
            {m.busyAtInvite && m.status === 'invited' ? ' · occupé à ce moment-là' : ''}
          </Text>
        </Text>
      ))}

      <Label>Compter dans une jauge</Label>
      <Row wrap gap={6}>
        <Chip label="Aucune" on={!share?.routineId} onPress={() => useMulti.getState().setShare(s.id, null)} />
        {routines.map((r) => (
          <Chip key={r.id} label={r.name} color={ROUTINE_COLORS[r.color].main} on={share?.routineId === r.id} onPress={() => useMulti.getState().setShare(s.id, r.id)} />
        ))}
      </Row>
      <Text style={s2.small}>Ce choix ne regarde que toi : les autres ne le voient pas.</Text>

      {editing ? (
        <ProposeEditor s={s} from={t} onDone={() => setEditing(false)} />
      ) : (
        <Btn label="Proposer un autre horaire" kind="soft" onPress={() => setEditing(true)} />
      )}
      <Btn
        label="Me retirer"
        kind="danger"
        onPress={() =>
          confirm('Te retirer de cette séance ?', 'Les autres sont prévenus. Elle continue sans toi.', () => {
            queue({ k: 'leave', sessionId: s.id });
            closeSheet();
            say('Tu t’es retiré de la séance');
          }, 'Me retirer')
        }
      />
    </Sheet>
  );
}

/** Une invitation reçue : accepter, refuser, et prévenir si je suis occupé à ce moment-là. */
function InvitationSheet({ s, me }: { s: SharedSession; me: string }) {
  const allRoutines = useStore((st) => st.routines);
  const routines = allRoutines.filter((r) => !r.archived);
  const mine = myMember(s, me)!;
  const tag = routines.find((r) => r.name.toLowerCase() === (s.tag ?? '').toLowerCase());
  const [rid, setRid] = useState<string | null>(tag?.id ?? null);
  const org = s.members.find((m) => m.userId === s.organizerId);
  const answer = (yes: boolean) => {
    if (yes) useMulti.getState().setShare(s.id, rid);
    useMulti.getState().queue({ k: 'respond', sessionId: s.id, accept: yes });
    closeSheet();
    say(yes ? 'Acceptée : la séance est dans ta semaine' : 'Refusée. Tu peux changer d’avis tant que le jour n’est pas passé.');
  };
  return (
    <Sheet
      title={s.title}
      footer={
        <Row>
          <Btn label="Refuser" kind="soft" style={{ flex: 1 }} onPress={() => answer(false)} />
          <Btn label="Accepter" style={{ flex: 1 }} onPress={() => answer(true)} />
        </Row>
      }
    >
      <Text style={s2.when}>{when(s.date, s.start, s.end)}</Text>
      <Text style={s2.body}>
        Invitation de {org?.firstName ?? '?'}
        {s.tag ? `, étiquette « ${s.tag} »` : ''}. Avec : {s.members.filter((m) => m.userId !== me).map((m) => m.firstName).join(', ')}.
      </Text>
      {mine.busyAtInvite ? <Text style={s2.warn}>Tu es déjà occupé·e à ce moment-là.</Text> : null}
      <Label>Si tu acceptes, compter dans</Label>
      <Row wrap gap={6}>
        <Chip label="Aucune jauge" on={!rid} onPress={() => setRid(null)} />
        {routines.map((r) => (
          <Chip key={r.id} label={r.name} color={ROUTINE_COLORS[r.color].main} on={rid === r.id} onPress={() => setRid(r.id)} />
        ))}
      </Row>
    </Sheet>
  );
}

/** Le « ? » : l'ancien et le nouvel horaire, avec le jour, et trois réponses. */
function ProposalBox({ s, p, me }: { s: SharedSession; p: Proposal; me: string }) {
  const [counter, setCounter] = useState(false);
  const same = s.date === p.date;
  const vote = (yes: boolean) => {
    useMulti.getState().queue({ k: 'vote', sessionId: s.id, proposalId: p.id, yes });
    say(yes ? 'Accepté : tu passes au nouvel horaire' : 'Refusé : l’horaire ne change pas pour toi');
  };
  return (
    <View style={s2.ask} accessible={false}>
      <Text style={s2.askTitle}>? {p.byName} propose de changer l’horaire</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={s2.box} accessible accessibilityLabel={`Ancien horaire : ${when(s.date, s.start, s.end)}`}>
          <Text style={s2.boxLabel}>Ancien horaire</Text>
          <Text style={s2.boxWhen}>{same ? when(s.date, s.start, s.end, true) : when(s.date, s.start, s.end)}</Text>
        </View>
        <View style={[s2.box, { borderColor: C.accent }]} accessible accessibilityLabel={`Proposé : ${when(p.date, p.start, p.end)}`}>
          <Text style={s2.boxLabel}>Proposé</Text>
          <Text style={s2.boxWhen}>{same ? when(p.date, p.start, p.end, true) : when(p.date, p.start, p.end)}</Text>
        </View>
      </View>
      {counter ? (
        <ProposeEditor s={s} from={{ date: p.date, start: p.start, end: p.end }} replyTo={p.id} onDone={() => setCounter(false)} />
      ) : (
        <Row>
          <Btn label="Refuser" kind="soft" style={{ flex: 1 }} onPress={() => vote(false)} />
          <Btn label="Autre créneau" kind="soft" style={{ flex: 1 }} onPress={() => setCounter(true)} />
          <Btn label="Accepter" style={{ flex: 1 }} onPress={() => vote(true)} />
        </Row>
      )}
    </View>
  );
}

/** Choisir un jour et des heures, puis proposer : le changement vaut tout de suite pour moi. */
function ProposeEditor({
  s,
  from,
  replyTo,
  onDone,
}: {
  s: SharedSession;
  from: { date: string; start: number; end: number };
  replyTo?: string;
  onDone: () => void;
}) {
  const [d, setD] = useState(from);
  const days = weekDays(mondayOf(d.date >= today() ? d.date : today()));
  const shift = (k: 'start' | 'end', n: number) =>
    setD((x) => {
      const y = { ...x, [k]: Math.max(0, Math.min(1440, x[k] + n)) };
      if (y.end - y.start < 15) return x;
      return y;
    });
  const send = () => {
    if (d.date === from.date && d.start === from.start && d.end === from.end) return say('Change le jour ou l’heure d’abord');
    useMulti.getState().queue({ k: 'propose', sessionId: s.id, date: d.date, start: d.start, end: d.end, replyTo: replyTo ?? null });
    onDone();
    say(replyTo ? 'Contre-proposition envoyée' : 'Proposition envoyée : les autres voient un « ? »');
  };
  return (
    <View style={{ gap: 8 }}>
      <Label>{replyTo ? 'Ton créneau' : 'Nouvel horaire'}</Label>
      <Row wrap gap={6}>
        {[...days, addDays(days[6], 1)].filter((x) => x >= today()).slice(0, 7).map((iso) => (
          <Chip key={iso} label={`${dayShort(iso)} ${dayNum(iso)}`} a11y={dayLabel(iso)} on={d.date === iso} onPress={() => setD({ ...d, date: iso })} />
        ))}
      </Row>
      <Stepper label="Début" value={fmtRange(d.start, d.end).split(' – ')[0]} onMinus={() => shift('start', -15)} onPlus={() => shift('start', 15)} a11yUnit="15 minutes sur le début" />
      <Stepper label="Fin" value={fmtRange(d.start, d.end).split(' – ')[1]} onMinus={() => shift('end', -15)} onPlus={() => shift('end', 15)} a11yUnit="15 minutes sur la fin" />
      <Text style={s2.small}>Durée : {fmtDuration(d.end - d.start)}. Pour toi, le changement vaut tout de suite ; les autres le valident.</Text>
      <Row>
        <Btn label="Annuler" kind="soft" style={{ flex: 1 }} onPress={onDone} />
        <Btn label="Proposer" style={{ flex: 1 }} onPress={send} />
      </Row>
    </View>
  );
}

/* ---------- Proposition d'un ami proche dans ma semaine ---------- */

/** Un ami proche propose un créneau, ou un autre horaire pour un de mes blocs : j'accepte ou je refuse. */
export function AskSheet({ proposalId }: { proposalId: string }) {
  const p = useMulti((m) => (m.blockProposals ?? []).find((x) => x.id === proposalId));
  const blocks = useStore((st) => st.blocks);
  const allRoutines = useStore((st) => st.routines);
  const routines = allRoutines.filter((r) => !r.archived);
  const guess = routines.find((r) => r.name.toLowerCase() === (p?.title ?? '').toLowerCase());
  const [rid, setRid] = useState<string | null>(guess?.id ?? null);
  if (!p) return null;
  const target = p.targetBlock ? blocks.find((b) => b.id === p.targetBlock) : null;
  const gone = !!p.targetBlock && !target;
  const queue = useMulti.getState().queue;
  // Le message « X te propose… » n'a plus lieu d'être une fois la réponse donnée : on l'efface avec.
  const clearNotice = () => {
    const what = `« ${p.title || 'Séance'} »`;
    for (const n of useMulti.getState().notices)
      if (n.text.startsWith(p.byName) && n.text.includes(what) && /te propose un créneau|propose de déplacer/.test(n.text)) queue({ k: 'dismiss', noticeId: n.id });
  };
  const refuse = () => {
    clearNotice();
    queue({ k: 'answerAsk', id: p.id, accept: false });
    closeSheet();
    say(`Refusée : ${p.byName} est prévenu·e`);
  };
  const accept = () => {
    const st = useStore.getState();
    const rest = target ? st.blocks.filter((b) => b.id !== target.id) : st.blocks;
    const nb: Block = target
      ? { ...target, date: p.date, start: p.start, end: p.end }
      : { id: uid(), date: p.date, start: p.start, end: p.end, kind: rid ? 'session' : 'event', routineId: rid, title: rid ? undefined : p.title || 'Proposition' };
    const rep = placeReport(rest, nb);
    if (rep === 'none') return say('Ce créneau tombe sur un ponctuel verrouillé : déverrouille-le d’abord, ou refuse');
    st.commit(placeBlock(rest, nb));
    clearNotice();
    queue({ k: 'answerAsk', id: p.id, accept: true });
    closeSheet();
    say(rep === 'cut' ? 'Acceptée : posée autour de tes ponctuels' : target ? 'Acceptée : le bloc est déplacé' : 'Acceptée : c’est dans ta semaine');
  };
  return (
    <Sheet
      title={p.title || 'Proposition'}
      footer={
        <Row>
          <Btn label="Refuser" kind="soft" style={{ flex: 1 }} onPress={refuse} />
          <Btn label="Accepter" style={{ flex: 1 }} onPress={gone ? () => say('Ce bloc n’est plus dans ta semaine : refuse la proposition') : accept} />
        </Row>
      }
    >
      <Text style={s2.askTitle}>? {target || gone ? `${p.byName} propose de déplacer ce bloc` : `${p.byName} te propose ce créneau`}</Text>
      {target ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={s2.box} accessible accessibilityLabel={`Horaire actuel : ${when(target.date, target.start, target.end)}`}>
            <Text style={s2.boxLabel}>Horaire actuel</Text>
            <Text style={s2.boxWhen}>{when(target.date, target.start, target.end)}</Text>
          </View>
          <View style={[s2.box, { borderColor: C.accent }]} accessible accessibilityLabel={`Proposé : ${when(p.date, p.start, p.end)}`}>
            <Text style={s2.boxLabel}>Proposé</Text>
            <Text style={s2.boxWhen}>{when(p.date, p.start, p.end)}</Text>
          </View>
        </View>
      ) : (
        <Text style={s2.when}>{when(p.date, p.start, p.end)}</Text>
      )}
      {gone ? <Text style={s2.warn}>Ce bloc n’est plus dans ta semaine.</Text> : null}
      {!target && !gone ? (
        <>
          <Label>Si tu acceptes, compter dans</Label>
          <Row wrap gap={6}>
            <Chip label="Ponctuel" on={!rid} onPress={() => setRid(null)} />
            {routines.map((r) => (
              <Chip key={r.id} label={r.name} color={ROUTINE_COLORS[r.color].main} on={rid === r.id} onPress={() => setRid(r.id)} />
            ))}
          </Row>
        </>
      ) : null}
      <Text style={s2.small}>
        {p.byName} te voit en ami·e proche, c’est pour ça qu’elle ou il peut proposer. Rien ne change dans ta semaine tant que tu n’as pas accepté.
      </Text>
    </Sheet>
  );
}

/** Ouvre la bonne fiche pour un bloc calculé de la grille : séance partagée ou proposition d'un ami. */
export const openShared = (b: Block) =>
  b.ask ? openSheet(<AskSheet proposalId={b.ask.proposalId} />) : b.shared ? openSheet(<SharedSheet sessionId={b.shared.sessionId} />) : undefined;

const s = themed(() =>
  StyleSheet.create({
    body: { fontSize: 14, color: C.ink2, lineHeight: 20 },
  }),
);

const s2 = themed(() =>
  StyleSheet.create({
    when: { fontSize: 18, fontWeight: '800', color: C.ink },
    body: { fontSize: 14, color: C.ink2, lineHeight: 20 },
    small: { fontSize: 13, color: C.ink3 },
    warn: { fontSize: 14, color: C.danger, fontWeight: '700' },
    member: { fontSize: 15, fontWeight: '700', color: C.ink },
    memberSub: { fontSize: 13, fontWeight: '500', color: C.ink2 },
    alert: { backgroundColor: C.soft, borderRadius: 14, padding: 12, gap: 8 },
    alertTitle: { fontSize: 15, fontWeight: '800', color: C.ink },
    ask: { backgroundColor: C.soft, borderRadius: 14, padding: 12, gap: 8 },
    askTitle: { fontSize: 15, fontWeight: '800', color: C.ink },
    box: { flex: 1, borderWidth: 2, borderColor: C.line, borderRadius: 12, padding: 10, backgroundColor: C.card },
    boxLabel: { fontSize: 12, fontWeight: '800', color: C.ink2 },
    boxWhen: { fontSize: 14, fontWeight: '800', color: C.ink, marginTop: 2 },
  }),
);
