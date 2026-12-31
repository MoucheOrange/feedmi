// Onglet Invitations (version 2) : en haut celles qui attendent ma réponse, puis celles déjà dans ma
// semaine, puis celles que j'ai refusées (pour changer d'avis). Chacune sort de la liste une fois son jour passé.
import React, { useEffect } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { dayLabel, fmtRange, today } from '../../model/time';
import { frenchSpaces } from '../../model/text';
import { isDemo } from '../../multi/pick';
import { useMulti } from '../../multi/store';
import { aloneIn, BlockProposal, isConfirmed, myMember, pendingFor, SharedSession } from '../../multi/types';
import { AccountCard } from '../multi/AccountCard';
import { FriendsSheet } from '../multi/FriendsSheet';
import { AskSheet, SharedSheet } from '../multi/SessionSheets';
import { C, HIT, themed } from '../theme';
import { openSheet } from '../uiStore';

export function InvitationsScreen() {
  const profile = useMulti((m) => m.profile);
  const sessions = useMulti((m) => m.sessions);
  const notices = useMulti((m) => m.notices);
  const friends = useMulti((m) => m.friends);
  const requests = useMulti((m) => m.requests);
  const online = useMulti((m) => m.online);
  const outbox = useMulti((m) => m.outbox);
  const syncing = useMulti((m) => m.syncing);
  const error = useMulti((m) => m.error);
  const bprops = useMulti((m) => m.blockProposals);

  useEffect(() => {
    useMulti.getState().refresh();
  }, []);

  if (!profile)
    return (
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Text style={s.h1} accessibilityRole="header">
          Invitations
        </Text>
        <AccountCard />
      </ScrollView>
    );

  const me = profile.id;
  const live = sessions.filter((x) => !x.closed && x.date >= today());
  const status = (x: SharedSession) => myMember(x, me)?.status;
  const waiting = live.filter((x) => status(x) === 'invited');
  const asks = live.filter((x) => status(x) === 'accepted' && (pendingFor(x, me).length > 0 || aloneIn(x, me)));
  const coming = live.filter((x) => status(x) === 'accepted' && !asks.includes(x)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const declined = live.filter((x) => status(x) === 'declined');
  const incoming = requests.filter((r) => r.toId === me);
  const inMyWeek = (bprops ?? []).filter((p) => p.ownerId === me).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => useMulti.getState().flush()} />}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
        <Text style={[s.h1, { flex: 1, marginTop: 0 }]} accessibilityRole="header">
          Invitations
        </Text>
        <Pressable
          onPress={() => openSheet(<FriendsSheet />)}
          style={s.friendsBtn}
          accessibilityRole="button"
          accessibilityLabel={`Amis : ${friends.length}${incoming.length ? `, ${incoming.length} demande${incoming.length > 1 ? 's' : ''} reçue${incoming.length > 1 ? 's' : ''}` : ''}`}
        >
          <Text style={s.friendsText}>Amis · {friends.length}</Text>
          {incoming.length ? (
            <View style={s.badge}>
              <Text style={s.badgeText}>{incoming.length}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {isDemo() ? <Text style={s.demo}>Démonstration : Ludivine, Karim et Inès sont fictifs et répondent tout seuls.</Text> : null}
      {!online || outbox.length ? (
        <Text style={s.demo} accessibilityLiveRegion="polite">
          {online ? `Envoi en cours (${outbox.length})…` : `Hors ligne : ${outbox.length} action${outbox.length > 1 ? 's' : ''} partira${outbox.length > 1 ? 'ont' : ''} au retour du réseau.`}
        </Text>
      ) : null}
      {error ? <Text style={[s.demo, { color: C.danger }]}>{error}</Text> : null}

      {notices.length ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[s.section, { flex: 1 }]} accessibilityRole="header">
              Nouvelles
            </Text>
            {notices.length > 1 ? (
              <Pressable
                onPress={() => notices.forEach((n) => useMulti.getState().queue({ k: 'dismiss', noticeId: n.id }))}
                style={s.clearAll}
                accessibilityRole="button"
                accessibilityLabel={`Tout effacer, ${notices.length} nouvelles`}
              >
                <Text style={s.clearAllText}>Tout effacer</Text>
              </Pressable>
            ) : null}
          </View>
          {notices.slice(0, 6).map((n) => (
            <View key={n.id} style={s.notice}>
              <Text style={[s.body, { flex: 1, color: C.ink }]}>{frenchSpaces(n.text)}</Text>
              <Pressable
                onPress={() => useMulti.getState().queue({ k: 'dismiss', noticeId: n.id })}
                style={s.close}
                accessibilityRole="button"
                accessibilityLabel={`Effacer : ${n.text}`}
              >
                <Text style={{ color: C.ink3, fontWeight: '800' }}>✕</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      {inMyWeek.length ? (
        <View style={{ gap: 6 }}>
          <Text style={s.section} accessibilityRole="header">
            Propositions dans ta semaine
          </Text>
          {inMyWeek.map((p) => (
            <AskItem key={p.id} p={p} />
          ))}
        </View>
      ) : null}

      <Section title="En attente de ta réponse" list={[...waiting, ...asks]} me={me} empty="Aucune invitation à traiter." />
      <Section title="À venir, déjà dans ta semaine" list={coming} me={me} empty="Rien de prévu avec tes amis pour l’instant. Garde le doigt sur une séance, puis « Inviter »." />
      {declined.length ? <Section title="Refusées" list={declined} me={me} empty="" /> : null}
    </ScrollView>
  );
}

function Section({ title, list, me, empty }: { title: string; list: SharedSession[]; me: string; empty: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.section} accessibilityRole="header">
        {title}
      </Text>
      {list.length ? (
        list.map((x) => <Item key={x.id} x={x} me={me} />)
      ) : (
        <View style={s.empty}>
          <Text style={s.body}>{empty}</Text>
        </View>
      )}
    </View>
  );
}

function AskItem({ p }: { p: BlockProposal }) {
  const tag = p.targetBlock ? `? ${p.byName} propose de déplacer ce bloc` : `? ${p.byName} te propose ce créneau`;
  return (
    <Pressable
      onPress={() => openSheet(<AskSheet proposalId={p.id} />)}
      style={({ pressed }) => [s.item, pressed && { backgroundColor: C.soft }]}
      accessibilityRole="button"
      accessibilityLabel={`${p.title || 'Proposition'}, ${dayLabel(p.date)}, ${fmtRange(p.start, p.end)}. ${tag}`}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.itemTitle}>? {p.title || 'Proposition'}</Text>
        <Text style={s.body}>
          {dayLabel(p.date).replace(/^./, (c) => c.toUpperCase())} · {fmtRange(p.start, p.end)}
        </Text>
        <Text style={[s.small, { color: C.ink, fontWeight: '800' }]}>{tag}</Text>
      </View>
      <Text style={{ fontSize: 20, color: C.ink3 }}>›</Text>
    </Pressable>
  );
}

function Item({ x, me }: { x: SharedSession; me: string }) {
  const m = myMember(x, me);
  const others = x.members.filter((y) => y.userId !== me);
  const going = others.filter((y) => y.status === 'accepted').map((y) => y.firstName);
  const asks = pendingFor(x, me);
  const tag =
    m?.status === 'invited'
      ? m.busyAtInvite
        ? 'Tu es occupé·e à ce moment-là'
        : 'À toi de répondre'
      : asks.length
        ? `? ${asks[0].byName} propose un autre horaire`
        : aloneIn(x, me)
          ? 'Tu restes seul·e : garder ou supprimer ?'
          : m?.status === 'declined'
            ? 'Refusée : touche pour changer d’avis'
            : isConfirmed(x)
              ? `Avec ${going.join(', ')}`
              : 'En attente des réponses';
  return (
    <Pressable
      onPress={() => openSheet(<SharedSheet sessionId={x.id} />)}
      style={({ pressed }) => [s.item, pressed && { backgroundColor: C.soft }]}
      accessibilityRole="button"
      accessibilityLabel={`${x.title}, ${dayLabel(x.date)}, ${fmtRange(x.start, x.end)}. ${tag}`}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.itemTitle}>
          {asks.length ? '? ' : ''}
          {x.title}
          {x.tag ? <Text style={s.itemTag}> · {x.tag}</Text> : null}
        </Text>
        <Text style={s.body}>
          {dayLabel(x.date).replace(/^./, (c) => c.toUpperCase())} · {fmtRange(x.start, x.end)}
        </Text>
        <Text style={[s.small, (m?.status === 'invited' || asks.length > 0) && { color: C.ink, fontWeight: '800' }]}>{tag}</Text>
      </View>
      <Text style={{ fontSize: 20, color: C.ink3 }}>›</Text>
    </Pressable>
  );
}

const s = themed(() =>
  StyleSheet.create({
    h1: { fontSize: 28, fontWeight: '800', color: C.ink, marginTop: 8 },
    body: { fontSize: 14, color: C.ink2, lineHeight: 20 },
    small: { fontSize: 13, color: C.ink2 },
    demo: { fontSize: 13, color: C.ink2, backgroundColor: C.soft, borderRadius: 10, padding: 10 },
    clearAll: { minHeight: HIT, justifyContent: 'center', paddingHorizontal: 8 },
    clearAllText: { fontSize: 13, fontWeight: '800', color: C.ink },
    section: { fontSize: 13, fontWeight: '800', color: C.ink2, textTransform: 'uppercase', letterSpacing: 0.5 },
    empty: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.hourLine, borderRadius: 14, padding: 16 },
    item: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card, borderRadius: 14, padding: 14, minHeight: 72 },
    itemTitle: { fontSize: 16, fontWeight: '800', color: C.ink },
    itemTag: { fontSize: 13, fontWeight: '600', color: C.ink2 },
    notice: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.card, borderRadius: 12, paddingLeft: 12 },
    close: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
    friendsBtn: { minHeight: HIT, paddingHorizontal: 14, borderRadius: 24, backgroundColor: C.card, flexDirection: 'row', alignItems: 'center', gap: 6 },
    friendsText: { fontSize: 15, fontWeight: '800', color: C.ink },
    badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.now, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
    badgeText: { color: C.onNow, fontSize: 12, fontWeight: '900' },
  }),
);
