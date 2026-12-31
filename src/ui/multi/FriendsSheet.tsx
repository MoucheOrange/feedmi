// Mes amis : mon code, ajouter par code ou par lien (7 jours), ce que je montre à chacun,
// voir sa semaine, le retirer. Et mon compte : prénom, déconnexion, suppression.
import React, { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { addDays, dayLabel, dayNum, dayShort, fmtDuration, fmtHM, fmtRange, mondayOf, rangeLabel, today, weekDays } from '../../model/time';
import { getBackend, isDemo } from '../../multi/pick';
import { multi, useMulti } from '../../multi/store';
import { Access, Friend, FriendBlock } from '../../multi/types';
import { Btn, Chip, Field, Label, Row, Sheet, Stepper, confirm } from '../common/kit';
import { C, HIT, themed } from '../theme';
import { closeSheet, openSheet, say } from '../uiStore';

const err = (e: unknown) => say(e instanceof Error ? e.message : String(e));

export function FriendsSheet() {
  const profile = useMulti((m) => m.profile);
  const friends = useMulti((m) => m.friends);
  const requests = useMulti((m) => m.requests);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  if (!profile) return null;
  const incoming = requests.filter((r) => r.toId === profile.id);
  const outgoing = requests.filter((r) => r.fromId === profile.id);

  const add = async () => {
    const c = code.trim();
    if (!c) return say('Écris le code d’ami, par exemple LUD-1203, ou colle un lien');
    setBusy(true);
    try {
      if (c.includes('/')) {
        const name = await multi.acceptLink(c);
        say(`Toi et ${name} êtes maintenant amis`);
      } else {
        const r = await multi.addByCode(c);
        say(r === 'friends' ? 'Vous êtes déjà amis' : 'Demande envoyée : elle doit l’accepter');
      }
      setCode('');
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  };
  const shareLink = async () => {
    try {
      const l = await multi.createLink();
      const msg = `Rejoins-moi sur FeedMi : ${l.url} (valable 7 jours). Mon code d’ami : ${profile.friendCode}`;
      try {
        await Share.share({ message: msg });
      } catch {
        say(msg);
      }
    } catch (e) {
      err(e);
    }
  };

  return (
    <Sheet title="Amis">
      <View style={s.me}>
        <Text style={s.meLabel}>Ton code d’ami</Text>
        <Text style={s.meCode} selectable accessibilityLabel={`Ton code d’ami : ${profile.friendCode.split('').join(' ')}`}>
          {profile.friendCode}
        </Text>
        <Text style={s.small}>Donne-le de vive voix, ou envoie un lien d’invitation valable 7 jours.</Text>
        <Btn label="Envoyer un lien d’invitation" kind="soft" onPress={shareLink} />
      </View>

      <Field label="Ajouter un ami" value={code} onChange={setCode} placeholder="Son code (ex. INE-2042) ou son lien" autoCapitalize="characters" />
      <Btn label={busy ? 'Envoi…' : 'Ajouter'} onPress={add} disabled={busy} />

      {incoming.length ? (
        <>
          <Label>Demandes reçues</Label>
          {incoming.map((r) => (
            <View key={r.id} style={s.row}>
              <Text style={[s.name, { flex: 1 }]}>{r.fromName}</Text>
              <Chip label="Accepter" on onPress={() => multi.answerRequest(r.id, true).then(() => say(`Toi et ${r.fromName} êtes amis`), err)} />
              <Chip label="Refuser" onPress={() => multi.answerRequest(r.id, false).catch(err)} />
            </View>
          ))}
        </>
      ) : null}
      {outgoing.length ? <Text style={s.small}>En attente de réponse : {outgoing.map((r) => r.toName).join(', ')}.</Text> : null}

      <Label>{friends.length ? `${friends.length} ami${friends.length > 1 ? 's' : ''}` : 'Pas encore d’ami'}</Label>
      <Text style={s.small}>Un ami simple voit seulement si tu es libre ou occupé. Un ami proche voit le détail de ta semaine. Tu choisis pour chacun, sans réciproque.</Text>
      {friends.map((f) => (
        <FriendRow key={f.id} f={f} />
      ))}

      <AccountBlock />
    </Sheet>
  );
}

function FriendRow({ f }: { f: Friend }) {
  const set = (level: Access) => {
    useMulti.getState().queue({ k: 'access', friendId: f.id, level });
    say(level === 'close' ? `${f.firstName} voit maintenant le détail de ta semaine` : `${f.firstName} voit seulement libre ou occupé`);
  };
  return (
    <View style={s.friend}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={s.avatar}>
          <Text style={s.avatarText}>{f.firstName.slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.name}>{f.firstName}</Text>
          <Text style={s.small}>{f.theyGive === 'close' ? 'Te montre toute sa semaine' : 'Te montre libre ou occupé'}</Text>
        </View>
        <Pressable
          onPress={() => openSheet(<FriendWeekSheet f={f} />)}
          style={s.link}
          accessibilityRole="button"
          accessibilityLabel={`Voir la semaine de ${f.firstName}`}
        >
          <Text style={s.linkText}>Sa semaine ›</Text>
        </Pressable>
      </View>
      <Text style={s.small}>Ce que tu lui montres :</Text>
      <Row wrap gap={6}>
        <Chip label="Libre ou occupé" a11y={`${f.firstName} : ami simple`} on={f.iGive === 'simple'} onPress={() => set('simple')} />
        <Chip label="Toute ma semaine" a11y={`${f.firstName} : ami proche`} on={f.iGive === 'close'} onPress={() => set('close')} />
        <Chip
          label="Retirer"
          a11y={`Retirer ${f.firstName} de tes amis`}
          onPress={() =>
            confirm(`Retirer ${f.firstName} ?`, 'Vous ne verrez plus vos semaines. Vos séances partagées continuent.', () =>
              multi.removeFriend(f.id).then(() => say(`${f.firstName} retiré de tes amis`), err),
            'Retirer')
          }
        />
      </Row>
    </View>
  );
}

function AccountBlock() {
  const profile = useMulti((m) => m.profile)!;
  const [name, setName] = useState(profile.firstName);
  const demo = isDemo();
  return (
    <View style={s.account}>
      <Label>Ton compte{demo ? ' (démonstration)' : ''}</Label>
      {profile.email ? <Text style={s.small}>{profile.email}</Text> : null}
      <Field label="Prénom affiché" value={name} onChange={setName} maxLength={40} />
      {name.trim() && name.trim() !== profile.firstName ? (
        <Btn
          label="Enregistrer le prénom"
          kind="soft"
          onPress={() =>
            getBackend()
              .setFirstName(name)
              .then(() => useMulti.getState().refresh())
              .then(() => say('Prénom enregistré'), err)
          }
        />
      ) : null}
      <Row>
        <Btn
          label="Me déconnecter"
          kind="soft"
          style={{ flex: 1 }}
          onPress={() =>
            getBackend()
              .signOut()
              .then(() => {
                useMulti.getState().setProfile(null);
                closeSheet();
                say('Déconnecté : ta semaine reste sur ce téléphone');
              }, err)
          }
        />
        <Btn
          label="Supprimer mon compte"
          kind="danger"
          style={{ flex: 1 }}
          onPress={() =>
            confirm(
              'Supprimer ton compte ?',
              'Tes amitiés, tes séances partagées et ce que tes amis voyaient de ta semaine sont effacés du serveur. Ta semaine reste sur ce téléphone.',
              () =>
                getBackend()
                  .deleteAccount()
                  .then(() => {
                    useMulti.getState().setProfile(null);
                    closeSheet();
                    say('Compte supprimé');
                  }, err),
            )
          }
        />
      </Row>
    </View>
  );
}

/** La semaine d'un ami : le détail s'il est proche, sinon des créneaux « occupé ».
 *  Chez un ami qui me montre tout, je peux proposer un créneau ou un autre horaire pour un de ses blocs. */
export function FriendWeekSheet({ f }: { f: Friend }) {
  const [monday, setMonday] = useState(mondayOf(today()));
  const [blocks, setBlocks] = useState<FriendBlock[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  // Sélectionner la liste brute (un `.filter` dans le sélecteur ferait boucler le rendu).
  const allProps = useMulti((m) => m.blockProposals);
  const sent = (allProps ?? []).filter((p) => p.ownerId === f.id);
  const days = weekDays(monday);
  const canPropose = f.theyGive === 'close';
  useEffect(() => {
    setBlocks(null);
    multi.friendWeek(f.id, days[0], days[6]).then(setBlocks, (e) => {
      setBlocks([]);
      err(e);
    });
    // `days` se déduit de `monday` : la semaine affichée suffit comme dépendance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.id, monday]);
  const firstDay = days.find((d) => d >= today()) ?? days[0];
  if (draft) return <ProposeBlockSheet f={f} draft={draft} days={days} onDone={() => setDraft(null)} />;
  return (
    <Sheet title={`Semaine de ${f.firstName}`}>
      <Row>
        <Chip label="‹" a11y="Semaine précédente" onPress={() => setMonday(addDays(monday, -7))} />
        <Text style={[s.name, { flex: 1, textAlign: 'center', alignSelf: 'center' }]}>{rangeLabel(days[0], days[6])}</Text>
        <Chip label="›" a11y="Semaine suivante" onPress={() => setMonday(addDays(monday, 7))} />
      </Row>
      <Text style={s.small}>
        {canPropose
          ? `${f.firstName} te montre le détail : tu peux lui proposer un créneau, ou un autre horaire pour un de ses blocs. Elle ou il verra un « ? » à valider.`
          : `${f.firstName} te montre seulement ses moments occupés, sans le détail.`}
      </Text>
      {canPropose ? <Btn label="Proposer un créneau" kind="soft" onPress={() => setDraft({ title: '', date: firstDay, start: 1080, end: 1140 })} /> : null}
      {sent.length ? (
        <>
          <Label>Tes propositions en attente</Label>
          {sent.map((p) => (
            <Row key={p.id}>
              <Text style={[s.small, { flex: 1, alignSelf: 'center' }]}>
                ? {p.title || 'Créneau'} · {dayLabel(p.date)} {fmtRange(p.start, p.end)}
                {p.targetBlock ? ' (déplacement)' : ''}
              </Text>
              <Chip
                label="Retirer"
                a11y={`Retirer ta proposition ${p.title || ''}`}
                onPress={() => {
                  useMulti.getState().queue({ k: 'withdrawAsk', id: p.id });
                  say('Proposition retirée');
                }}
              />
            </Row>
          ))}
        </>
      ) : null}
      {blocks === null ? <Text style={s.small}>Chargement…</Text> : null}
      {blocks
        ? days.map((d) => {
            const list = blocks.filter((b) => b.date === d).sort((a, b) => a.start - b.start);
            return (
              <View key={d} style={s.day}>
                <Text
                  style={s.dayName}
                  accessibilityLabel={`${dayLabel(d)} : ${list.length ? list.map((b) => `${b.title ?? 'occupé'} ${fmtRange(b.start, b.end)}`).join(', ') : 'libre toute la journée'}`}
                >
                  {dayLabel(d).replace(/^./, (c) => c.toUpperCase())}
                </Text>
                {list.length ? (
                  list.map((b) => (
                    <View key={b.id} style={s.blockRow}>
                      <Text style={[s.small, { flex: 1 }]}>
                        {fmtRange(b.start, b.end)} · {b.title ?? (b.kind === 'off' ? 'indisponible' : 'occupé')}
                      </Text>
                      {canPropose && b.kind !== 'off' && d >= today() ? (
                        <Pressable
                          style={s.link}
                          accessibilityRole="button"
                          accessibilityLabel={`Proposer un autre horaire pour ${b.title ?? 'ce bloc'}`}
                          onPress={() => setDraft({ title: b.title ?? '', date: b.date, start: b.start, end: b.end, target: b })}
                        >
                          <Text style={s.linkText}>Déplacer ?</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ))
                ) : (
                  <Text style={s.small}>Libre toute la journée</Text>
                )}
              </View>
            );
          })
        : null}
    </Sheet>
  );
}

type Draft = { title: string; date: string; start: number; end: number; target?: FriendBlock };

/** Choisir le jour, les heures et un titre, puis proposer : l'ami voit un « ? » dans sa semaine. */
function ProposeBlockSheet({ f, draft, days, onDone }: { f: Friend; draft: Draft; days: string[]; onDone: () => void }) {
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const t = draft.target;
  const shift = (k: 'start' | 'end', n: number) =>
    setD((x) => {
      const y = { ...x, [k]: Math.max(0, Math.min(1440, x[k] + n)) };
      return y.end - y.start < 15 ? x : y;
    });
  const unchanged = !!t && d.date === t.date && d.start === t.start && d.end === t.end;
  const send = async () => {
    if (unchanged) return say('Change le jour ou l’heure d’abord');
    setBusy(true);
    try {
      await multi.proposeBlock({ ownerId: f.id, targetBlock: t?.id ?? null, date: d.date, start: d.start, end: d.end, title: d.title.trim() || null });
      say(`Proposé à ${f.firstName} : elle ou il voit un « ? »`);
      onDone();
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={t ? `Déplacer « ${t.title ?? 'bloc'} »` : `Proposer à ${f.firstName}`}
      footer={
        <Row>
          <Btn label="Annuler" kind="soft" style={{ flex: 1 }} onPress={onDone} />
          <Btn label={busy ? 'Envoi…' : 'Proposer'} style={{ flex: 1 }} onPress={send} />
        </Row>
      }
    >
      {t ? <Text style={s.small}>Horaire actuel : {dayLabel(t.date)} · {fmtRange(t.start, t.end)}</Text> : <Field label="Titre" value={d.title} onChange={(v) => setD({ ...d, title: v })} placeholder="ex. Footing" maxLength={80} />}
      <Label>Jour</Label>
      <Row wrap gap={6}>
        {days.filter((x) => x >= today()).map((iso) => (
          <Chip key={iso} label={`${dayShort(iso)} ${dayNum(iso)}`} a11y={dayLabel(iso)} on={d.date === iso} onPress={() => setD({ ...d, date: iso })} />
        ))}
      </Row>
      <Stepper label="Début" value={fmtHM(d.start)} onMinus={() => shift('start', -15)} onPlus={() => shift('start', 15)} a11yUnit="15 minutes sur le début" />
      <Stepper label="Fin" value={fmtHM(d.end)} onMinus={() => shift('end', -15)} onPlus={() => shift('end', 15)} a11yUnit="15 minutes sur la fin" />
      <Text style={s.small}>Durée : {fmtDuration(d.end - d.start)}. Rien ne change chez {f.firstName} tant qu’elle ou il n’a pas accepté.</Text>
    </Sheet>
  );
}

const s = themed(() =>
  StyleSheet.create({
    me: { backgroundColor: C.soft, borderRadius: 14, padding: 14, gap: 6 },
    meLabel: { fontSize: 13, fontWeight: '800', color: C.ink2 },
    meCode: { fontSize: 26, fontWeight: '900', color: C.ink, letterSpacing: 2 },
    small: { fontSize: 13, color: C.ink2, lineHeight: 18 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: HIT },
    name: { fontSize: 15, fontWeight: '800', color: C.ink },
    friend: { backgroundColor: C.soft, borderRadius: 14, padding: 12, gap: 6 },
    avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
    avatarText: { color: C.onInk, fontWeight: '900', fontSize: 15 },
    link: { minHeight: HIT, justifyContent: 'center', paddingHorizontal: 6 },
    linkText: { fontSize: 14, fontWeight: '800', color: C.ink },
    account: { gap: 8, marginTop: 10, borderTopWidth: 1, borderColor: C.divider, paddingTop: 12 },
    day: { gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderColor: C.divider },
    dayName: { fontSize: 14, fontWeight: '800', color: C.ink },
    blockRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  }),
);
