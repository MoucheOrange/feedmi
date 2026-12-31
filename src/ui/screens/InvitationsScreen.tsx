// Onglet Invitations : réservé à la version 2 (amis, séances partagées).
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, themed } from '../theme';

export function InvitationsScreen() {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Text style={s.h1} accessibilityRole="header">
        Invitations
      </Text>
      <View style={s.card}>
        <Text style={s.title}>Arrive avec la version 2</Text>
        <Text style={s.body}>
          Tu pourras inviter des amis (proches ou simples), recevoir leurs propositions avec un « ? » et partager des séances. Ici
          s'afficheront, dans l'ordre : celles qui attendent ta réponse, celles déjà dans ta semaine, puis celles que tu as refusées, jusqu'à ce que
          leur jour passe.
        </Text>
      </View>
      {['En attente de ta réponse', 'Acceptées, déjà dans ta semaine', 'Refusées'].map((t) => (
        <View key={t} style={{ gap: 6 }}>
          <Text style={s.section}>{t}</Text>
          <View style={s.empty}>
            <Text style={s.body}>Rien pour l'instant.</Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const s = themed(() => StyleSheet.create({
  h1: { fontSize: 28, fontWeight: '800', color: C.ink, marginTop: 8 },
  card: { backgroundColor: C.card, borderRadius: 16, padding: 16, gap: 6 },
  title: { fontSize: 17, fontWeight: '800', color: C.ink },
  body: { fontSize: 14, color: C.ink2, lineHeight: 20 },
  section: { fontSize: 13, fontWeight: '800', color: C.ink2, textTransform: 'uppercase', letterSpacing: 0.5 },
  empty: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.hourLine, borderRadius: 14, padding: 16 },
}));
