// Connexion sans mot de passe : prénom, e-mail, puis le code à 6 chiffres reçu par e-mail.
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getBackend, isDemo } from '../../multi/pick';
import { useMulti } from '../../multi/store';
import { Btn, Field } from '../common/kit';
import { C, themed } from '../theme';
import { say } from '../uiStore';

export function AccountCard() {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const demo = isDemo();

  const send = async () => {
    setErr(null);
    if (!name.trim()) return setErr('Écris ton prénom : tes amis le verront.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Cette adresse e-mail ne semble pas valide.');
    setBusy(true);
    try {
      await getBackend().sendCode(email.trim(), name.trim());
      setStep('code');
      say(demo ? 'Démonstration : n’importe quel code à 6 chiffres' : `Code envoyé à ${email.trim()}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const verify = async () => {
    setErr(null);
    if (!/^\d{6}$/.test(code.trim())) return setErr('Le code fait 6 chiffres.');
    setBusy(true);
    try {
      const p = await getBackend().verifyCode(email.trim(), code.trim());
      useMulti.getState().setProfile(p);
      await useMulti.getState().refresh();
      say(`Bienvenue ${p.firstName} : ton code d’ami est ${p.friendCode}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.card}>
      <Text style={s.title} accessibilityRole="header">
        Partager avec tes amis
      </Text>
      <Text style={s.body}>
        Pour inviter des amis et partager des séances, crée ton compte : ton prénom et ton e-mail suffisent, sans mot de passe. Ta semaine
        reste sur ton téléphone tant que tu ne la partages pas.
      </Text>
      {demo ? (
        <Text style={[s.body, { color: C.ink }]}>
          Mode démonstration : Ludivine, Karim et Inès sont des amis fictifs qui répondent tout seuls. N’importe quel code à 6 chiffres
          fonctionne.
        </Text>
      ) : null}
      {step === 'email' ? (
        <>
          <Field label="Prénom" value={name} onChange={setName} placeholder="Ex. Mouche" maxLength={40} />
          <Field label="E-mail" value={email} onChange={setEmail} placeholder="toi@exemple.fr" keyboard="email-address" autoCapitalize="none" />
          <Btn label={busy ? 'Envoi…' : 'Recevoir un code'} onPress={send} disabled={busy} />
        </>
      ) : (
        <>
          <Text style={s.body}>
            Un code à 6 chiffres est parti vers {email.trim()}. Il est valable une heure.
          </Text>
          <Field label="Code reçu" value={code} onChange={(t) => setCode(t.replace(/\D/g, ''))} placeholder="123456" keyboard="number-pad" maxLength={6} />
          <Btn label={busy ? 'Vérification…' : 'Me connecter'} onPress={verify} disabled={busy} />
          <Btn label="Changer d’adresse" kind="soft" onPress={() => setStep('email')} />
        </>
      )}
      <Text style={s.err} accessibilityLiveRegion="polite">
        {err ?? ''}
      </Text>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    card: { backgroundColor: C.card, borderRadius: 16, padding: 16, gap: 10 },
    title: { fontSize: 18, fontWeight: '800', color: C.ink },
    body: { fontSize: 14, color: C.ink2, lineHeight: 20 },
    err: { fontSize: 13, color: C.danger, fontWeight: '700', minHeight: 4 },
  }),
);
