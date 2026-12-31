// Fiches et menus de l'écran Semaine. Ils s'ouvrent tous au même endroit,
// en bas de l'écran, et se ferment en touchant à côté.
import React, { useState } from "react";
import { Alert, Text, View } from "react-native";
import {
  isLocked,
  pasteBlocks,
  placeBlock,
  placeReport,
  toTemplateBlock,
  uid,
} from "../../model/rules";
import { useStore } from "../../model/store";
import {
  addDays,
  dayLabel,
  dayShort,
  dayNum,
  fmtDuration,
  fmtRange,
  isPast,
  isoWeek,
  mondayOf,
  weekDays,
  weekdayIndex,
  rangeLabel,
} from "../../model/time";
import { AlertKind, Block, BlockKind, TemplateBlock, Routine } from "../../model/types";
import {
  Btn,
  Check,
  Chip,
  Field,
  Label,
  MenuItem,
  Row,
  Sheet,
  Stepper,
  confirm,
} from "../common/kit";
import { C, ROUTINE_COLORS } from "../theme";
import { closeSheet, openSheet, say } from "../uiStore";
import { blockName } from "./GridBlock";

/* ---------- Fiche du bloc (Modifier) ---------- */

/** `fresh` : bloc qu'on vient de poser. Son jour et ses heures restent réglables jusqu'au premier enregistrement, même si c'est un ponctuel. */
export function BlockSheet({ blockId, fresh }: { blockId: string; fresh?: boolean }) {
  const { blocks, routines, commit, saveRoutine } = useStore.getState();
  const orig = blocks.find((b) => b.id === blockId);
  const [d, setD] = useState<Block | null>(orig ? { ...orig } : null);
  if (!d || !orig) return null;
  const set = (p: Partial<Block>) => setD({ ...d, ...p });
  const week = weekDays(mondayOf(d.date));
  const r = routines.find((x) => x.id === d.routineId);
  const past = isPast(orig.date, orig.end);
  // Le verrou compte s'il était déjà posé à l'ouverture de la fiche.
  const lk = !fresh && isLocked(orig);

  const save = () => {
    const rest = useStore.getState().blocks.filter((b) => b.id !== d.id);
    const nb = {
      ...d,
      title: d.kind === "event" ? d.title || "Événement" : d.title,
    };
    const rep = placeReport(rest, nb);
    if (rep === "none")
      return say("Pas de place : un ponctuel occupe ce créneau");
    commit(placeBlock(rest, nb));
    if (d.kind === "session" && d.routineId)
      useStore.getState().setSettings({ lastRoutineId: d.routineId });
    closeSheet();
    say(
      rep === "cut"
        ? "Enregistré, coupé autour du ponctuel"
        : `Enregistré : ${dayLabel(d.date)}, ${fmtRange(d.start, d.end)}`,
    );
  };
  const remove = () => {
    if (!fresh && isLocked(orig))
      return say("Verrouillé : déverrouille-le pour le supprimer");
    commit(useStore.getState().blocks.filter((b) => b.id !== d.id));
    closeSheet();
    say("Bloc supprimé. Annuler pour le récupérer.");
  };
  const shift = (field: "start" | "end", delta: number) => {
    let { start, end } = d;
    if (field === "start")
      start = Math.max(0, Math.min(end - 15, start + delta));
    else end = Math.min(1440, Math.max(start + 15, end + delta));
    set({ start, end });
  };

  return (
    <Sheet
      title={d.kind === "off" ? "Indisponibilité" : blockName(d, routines)}
      footer={
        <>
          <Btn label="Enregistrer" onPress={save} />
          {lk ? (
            <Btn
              label="⚿  Déverrouiller"
              kind="soft"
              onPress={() => set({ locked: false })}
            />
          ) : (
            <Row>
              {isLocked(d) ? (
                <Text style={{ flex: 1, color: C.ink2, fontSize: 13 }}>⚿ Verrouillé à l’enregistrement</Text>
              ) : (
                <Btn
                  label="Verrouiller"
                  kind="soft"
                  style={{ flex: 1 }}
                  onPress={() => set({ locked: true })}
                />
              )}
              <Btn
                label="Supprimer"
                kind="danger"
                style={{ flex: 1 }}
                onPress={() =>
                  confirm("Supprimer ce bloc ?", "Tu pourras le récupérer avec Annuler.", remove)
                }
              />
            </Row>
          )}
        </>
      }
    >
      {/* Une indisponibilité reste une indisponibilité : elle se gère dans l'onglet Indispo.
          Une séance peut devenir un ponctuel, et l'inverse. */}
      {d.kind === "off" ? (
        <Text style={{ color: C.ink2, fontSize: 14 }}>
          Indisponibilité : elle ne compte dans aucune jauge. Les séances et les ponctuels se posent dans l'onglet Routines.
        </Text>
      ) : (
      <>
      <Label>Type</Label>
      <Row wrap>
        {(
          [
            ["session", "Séance"],
            ["event", "Ponctuel"],
          ] as [BlockKind, string][]
        ).map(([k, l]) => (
          <Chip
            key={k}
            label={l}
            on={d.kind === k}
            onPress={() =>
              set({
                kind: k,
                routineId:
                  k === "off" ? null : (d.routineId ?? routines[0]?.id ?? null),
                // Le verrou revient à celui du type choisi (un ponctuel naît verrouillé), sauf verrou posé à la main.
                locked:
                  k === d.kind
                    ? d.locked
                    : d.locked === true
                      ? true
                      : undefined,
              })
            }
          />
        ))}
      </Row>
      </>
      )}
      {d.kind === "event" ? (
        <Field
          label="Titre"
          value={d.title || ""}
          onChange={(t) => set({ title: t })}
          placeholder="Ex. Dentiste"
        />
      ) : null}
      {d.kind !== "off" && routines.length ? (
        <>
          <Label>
            {d.kind === "event"
              ? "Compter dans une routine (facultatif)"
              : "Routine"}
          </Label>
          <Row wrap>
            {d.kind === "event" ? (
              <Chip
                label="Aucune"
                on={!d.routineId}
                onPress={() => set({ routineId: null })}
              />
            ) : null}
            {routines
              .filter((x) => !x.archived)
              .map((x) => (
                <Chip
                  key={x.id}
                  label={x.name}
                  color={ROUTINE_COLORS[x.color].main}
                  on={d.routineId === x.id}
                  onPress={() => set({ routineId: x.id })}
                />
              ))}
          </Row>
        </>
      ) : null}
      {lk ? (
        <View
          style={{
            backgroundColor: C.soft,
            borderRadius: 12,
            padding: 12,
            gap: 4,
          }}
          accessible
        >
          <Text style={{ color: C.ink, fontWeight: "800", fontSize: 16 }}>
            ⚿ {dayLabel(d.date).replace(/^./, (c) => c.toUpperCase())} ·{" "}
            {fmtRange(d.start, d.end)}
          </Text>
          <Text style={{ color: C.ink2, fontSize: 14 }}>
            {d.kind === "event"
              ? "Un ponctuel est verrouillé d’office."
              : "Ce bloc est verrouillé."}{" "}
            Déverrouille-le pour changer le jour ou l’heure, le déplacer ou le
            supprimer.
          </Text>
        </View>
      ) : (
        <>
          <Label>Jour</Label>
          <Row wrap gap={6}>
            {week.map((iso) => (
              <Chip
                key={iso}
                label={`${dayShort(iso)} ${dayNum(iso)}`}
                a11y={dayLabel(iso)}
                on={d.date === iso}
                onPress={() => set({ date: iso })}
              />
            ))}
          </Row>
          <Stepper
            label="Début"
            value={fmtRange(d.start, d.end).split(" – ")[0]}
            onMinus={() => shift("start", -15)}
            onPlus={() => shift("start", 15)}
            a11yUnit="15 minutes sur le début"
          />
          <Stepper
            label="Fin"
            value={fmtRange(d.start, d.end).split(" – ")[1]}
            onMinus={() => shift("end", -15)}
            onPlus={() => shift("end", 15)}
            a11yUnit="15 minutes sur la fin"
          />
          {/* Durées en un toucher : la fin suit, le début ne bouge pas. */}
          <Label>Durée : {fmtDuration(d.end - d.start)}</Label>
          <Row wrap gap={6}>
            {[30, 60, 90, 120, 180].map((m) => (
              <Chip
                key={m}
                label={fmtDuration(m)}
                a11y={`Durée ${fmtDuration(m)}`}
                on={d.end - d.start === m}
                onPress={() => set({ end: Math.min(1440, d.start + m), start: Math.min(d.start, 1440 - m) })}
              />
            ))}
          </Row>
        </>
      )}
      {past && d.kind !== "off" ? (
        <>
          <Label>Cette fois</Label>
          <Row>
            <Chip
              label="Fait"
              on={!d.skipped}
              onPress={() => set({ skipped: false })}
            />
            <Chip
              label="Pas fait cette fois"
              on={!!d.skipped}
              onPress={() => set({ skipped: true })}
            />
          </Row>
        </>
      ) : null}
      {d.kind !== "off" ? (
        <>
          <Label>Alerte</Label>
          <Row wrap>
            {(
              [
                [null, "Par défaut"],
                ["none", "Aucune"],
                ["notification", "Notification"],
                ["alarm", "Alarme"],
              ] as [AlertKind | null, string][]
            ).map(([k, l]) => (
              <Chip
                key={String(k)}
                label={l}
                on={(d.alert ?? null) === k}
                onPress={() => set({ alert: k })}
              />
            ))}
          </Row>
        </>
      ) : null}
      {r && r.tasks.length ? (
        <>
          <Label>Tâches de {r.name}</Label>
          {r.tasks.map((t) => (
            <Check
              key={t.id}
              label={t.text}
              on={t.done}
              onPress={() =>
                saveRoutine({
                  ...r,
                  tasks: r.tasks.map((x) =>
                    x.id === t.id ? { ...x, done: !x.done } : x,
                  ),
                })
              }
            />
          ))}
        </>
      ) : null}
      <Field
        label="Note du jour"
        value={d.note || ""}
        onChange={(t) => set({ note: t })}
        multiline
        placeholder="Facultatif"
      />
    </Sheet>
  );
}

/* ---------- Changer de routine (Projet) ---------- */

export function RoutinePicker({ blockId }: { blockId: string }) {
  const { routines } = useStore.getState();
  const pick = (rid: string | null) => {
    const { blocks, commit } = useStore.getState();
    commit(
      blocks.map((b) =>
        b.id === blockId
          ? { ...b, routineId: rid, kind: b.kind === "off" ? "off" : b.kind }
          : b,
      ),
    );
    if (rid) useStore.getState().setSettings({ lastRoutineId: rid });
    closeSheet();
    const r = routines.find((x) => x.id === rid);
    say(r ? `Rangé dans ${r.name}` : "Sans routine");
  };
  return (
    <Sheet title="Changer de routine">
      {routines
        .filter((x) => !x.archived)
        .map((r) => (
          <MenuItem key={r.id} label={r.name} onPress={() => pick(r.id)} />
        ))}
      {!routines.length ? (
        <Text style={{ color: C.ink2 }}>Aucune routine pour l'instant.</Text>
      ) : null}
    </Sheet>
  );
}

/* ---------- Coller avec validation ---------- */

export function PasteConfirm({
  title,
  targets,
  layers,
}: {
  title: string;
  targets: { date: string; items: TemplateBlock[] }[];
  layers: ("routine" | "off")[];
}) {
  const { blocks, commit } = useStore.getState();
  const preview = pasteBlocks(blocks, targets, layers);
  const added = targets.reduce(
    (s, t) =>
      s +
      t.items.filter((i) =>
        layers.includes(i.kind === "off" ? "off" : "routine"),
      ).length,
    0,
  );
  return (
    <Sheet
      title={title}
      footer={
        <>
          <Btn
            label="Valider"
            onPress={() => {
              commit(preview.next);
              closeSheet();
              say(
                `${added} bloc${added > 1 ? "s" : ""} collé${added > 1 ? "s" : ""}`,
              );
            }}
          />
          <Btn label="Annuler" kind="soft" onPress={closeSheet} />
        </>
      }
    >
      <Text style={{ fontSize: 15, color: C.ink, lineHeight: 22 }}>
        {added} bloc{added > 1 ? "s" : ""} à poser.{"\n"}
        {preview.replaced} plage{preview.replaced > 1 ? "s" : ""} posée
        {preview.replaced > 1 ? "s" : ""} à la main sera
        {preview.replaced > 1 ? "ont" : ""} remplacée
        {preview.replaced > 1 ? "s" : ""}.{"\n"}
        {preview.keptLocked} plage{preview.keptLocked > 1 ? "s" : ""}{" "}
        verrouillée{preview.keptLocked > 1 ? "s" : ""} conservée
        {preview.keptLocked > 1 ? "s" : ""}.
      </Text>
    </Sheet>
  );
}

/* ---------- Enregistrer un modèle ---------- */

export function SaveWeekTemplate({ monday }: { monday: string }) {
  const st = useStore.getState();
  const days = weekDays(monday);
  const inWeek = st.blocks.filter((b) => days.includes(b.date));
  const nOff = inWeek.filter((b) => b.kind === "off").length;
  const nSes = inWeek.filter((b) => b.kind === "session").length;
  const nEv = inWeek.filter((b) => b.kind === "event").length;
  const [name, setName] = useState(
    st.weekTemplates.length ? "" : "Semaine boulot",
  );
  const [off, setOff] = useState(true);
  const [ses, setSes] = useState(true);
  const [ev, setEv] = useState(false);
  const [def, setDef] = useState(true);
  const save = () => {
    const tpl = {
      id: uid(),
      name: name.trim() || `Semaine ${isoWeek(monday)}`,
      days: days.map((iso) =>
        inWeek
          .filter(
            (b) =>
              b.date === iso &&
              ((b.kind === "off" && off) ||
                (b.kind === "session" && ses) ||
                (b.kind === "event" && ev)),
          )
          .map(toTemplateBlock),
      ),
      includesOff: off,
      includesSessions: ses || ev,
    };
    st.saveWeekTemplate(tpl, def);
    closeSheet();
    say(`« ${tpl.name} » enregistrée`);
  };
  return (
    <Sheet
      title="Enregistrer comme semaine type"
      footer={<Btn label="Enregistrer" onPress={save} />}
    >
      <Field
        label="Nom"
        value={name}
        onChange={setName}
        placeholder="Ex. Semaine boulot"
      />
      <Label>Reprendre</Label>
      <Check
        label="Indisponibilités"
        sub={`${nOff} plage${nOff > 1 ? "s" : ""}`}
        on={off}
        onPress={() => setOff(!off)}
      />
      <Check
        label="Séances des routines"
        sub={`${nSes} séance${nSes > 1 ? "s" : ""}`}
        on={ses}
        onPress={() => setSes(!ses)}
      />
      <Check
        label="Événements ponctuels"
        sub={`${nEv}, liés à une date : non repris d'habitude`}
        on={ev}
        onPress={() => setEv(!ev)}
      />
      <Check
        label="Proposer cette semaine type pour les semaines suivantes"
        on={def}
        onPress={() => setDef(!def)}
      />
    </Sheet>
  );
}

export function SaveDayTemplate({ date }: { date: string }) {
  const st = useStore.getState();
  const items = st.blocks.filter((b) => b.date === date);
  const [name, setName] = useState("");
  return (
    <Sheet
      title="Enregistrer comme journée type"
      footer={
        <Btn
          label="Enregistrer"
          onPress={() => {
            const n = name.trim() || `Journée du ${dayLabel(date)}`;
            st.saveDayTemplate({
              id: uid(),
              name: n,
              blocks: items
                .filter((b) => b.kind !== "event")
                .map(toTemplateBlock),
            });
            closeSheet();
            say(`« ${n} » enregistrée`);
          }}
        />
      }
    >
      <Field
        label="Nom"
        value={name}
        onChange={setName}
        placeholder="Ex. Boulot matin"
      />
      <Text style={{ color: C.ink2 }}>
        {items.filter((b) => b.kind !== "event").length} bloc(s) repris. Les
        événements ponctuels restent liés à leur date.
      </Text>
    </Sheet>
  );
}

/* ---------- Menus du jour et de la semaine ---------- */

export function DayMenu({ date }: { date: string }) {
  const st = useStore.getState();
  return (
    <Sheet title={`${dayLabel(date)}`.replace(/^./, (c) => c.toUpperCase())}>
      <MenuItem
        label="Enregistrer comme journée type"
        onPress={() => openSheet(<SaveDayTemplate date={date} />)}
      />
      {st.dayTemplates.length ? (
        <MenuItem
          label="Coller une journée type"
          onPress={() =>
            openSheet(
              <Sheet title="Choisir une journée type">
                {st.dayTemplates.map((t) => (
                  <MenuItem
                    key={t.id}
                    label={t.name}
                    sub={`${t.blocks.length} bloc(s)`}
                    onPress={() =>
                      openSheet(
                        <PasteConfirm
                          title={`Coller « ${t.name} »`}
                          targets={[{ date, items: t.blocks }]}
                          layers={["routine", "off"]}
                        />,
                      )
                    }
                  />
                ))}
              </Sheet>,
            )
          }
        />
      ) : (
        <Text style={{ color: C.ink2 }}>
          Aucune journée type pour l'instant.
        </Text>
      )}
    </Sheet>
  );
}

export function WeekMenu({
  monday,
  onReview,
}: {
  monday: string;
  onReview: () => void;
}) {
  const st = useStore.getState();
  const days = weekDays(monday);
  return (
    <Sheet title={`Semaine ${isoWeek(monday)} · ${rangeLabel(monday, days[6])}`}>
      <MenuItem
        label="Faire le point"
        sub="Fait ou pas fait, séance par séance"
        onPress={onReview}
      />
      <MenuItem
        label="Enregistrer comme semaine type"
        onPress={() => openSheet(<SaveWeekTemplate monday={monday} />)}
      />
      {st.weekTemplates.length ? (
        <MenuItem
          label="Coller une semaine type"
          onPress={() =>
            openSheet(
              <Sheet title="Choisir une semaine type">
                {st.weekTemplates.map((t) => (
                  <MenuItem
                    key={t.id}
                    label={
                      t.name +
                      (st.settings.defaultWeekTemplateId === t.id
                        ? " (par défaut)"
                        : "")
                    }
                    sub={`${t.days.flat().length} bloc(s)`}
                    onPress={() =>
                      openSheet(
                        <PasteConfirm
                          title={`Coller « ${t.name} »`}
                          targets={days.map((iso, i) => ({
                            date: iso,
                            items: t.days[i],
                          }))}
                          layers={[
                            ...(t.includesOff ? (["off"] as const) : []),
                            ...(t.includesSessions
                              ? (["routine"] as const)
                              : []),
                          ]}
                        />,
                      )
                    }
                  />
                ))}
              </Sheet>,
            )
          }
        />
      ) : null}
    </Sheet>
  );
}

/* ---------- Faire le point ---------- */

export function Review({ monday }: { monday: string }) {
  const st = useStore.getState();
  const days = weekDays(monday);
  const past = st.blocks
    .filter(
      (b) => days.includes(b.date) && b.kind !== "off" && isPast(b.date, b.end),
    )
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const [skip, setSkip] = useState<Record<string, boolean>>(
    Object.fromEntries(past.map((b) => [b.id, !!b.skipped])),
  );
  const finish = () => {
    st.commit(
      st.blocks.map((b) => (b.id in skip ? { ...b, skipped: skip[b.id] } : b)),
    );
    st.setSettings({
      reviewedWeeks: [
        ...st.settings.reviewedWeeks.filter((w) => w !== monday),
        monday,
      ],
    });
    closeSheet();
    say("Point fait. La semaine suivante repart de zéro.");
  };
  return (
    <Sheet
      title="Faire le point"
      footer={<Btn label="Terminer" onPress={finish} />}
    >
      <Text style={{ color: C.ink2, lineHeight: 20 }}>
        Semaine {isoWeek(monday)}. Tout ce qui est passé compte comme fait, sauf
        si tu dis le contraire. Rien n'est reporté.
      </Text>
      {!past.length ? (
        <Text style={{ color: C.ink2 }}>
          Aucune séance passée cette semaine.
        </Text>
      ) : null}
      {past.map((b) => {
        const r = st.routines.find((x) => x.id === b.routineId);
        return (
          <View
            key={b.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              borderTopWidth: 1,
              borderColor: C.divider,
              paddingTop: 8,
            }}
          >
            <View
              style={{
                width: 8,
                height: 30,
                borderRadius: 3,
                backgroundColor: skip[b.id]
                  ? C.skippedBar
                  : r
                    ? ROUTINE_COLORS[r.color].main
                    : C.ink3,
              }}
            />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: "800", color: C.ink }}>
                {blockName(b, st.routines)}
              </Text>
              <Text style={{ color: C.ink3, fontSize: 13 }}>
                {dayShort(b.date)} {dayNum(b.date)} · {fmtRange(b.start, b.end)}
              </Text>
            </View>
            <Chip
              label="Fait"
              on={!skip[b.id]}
              onPress={() => setSkip({ ...skip, [b.id]: false })}
            />
            <Chip
              label="Pas fait"
              on={!!skip[b.id]}
              color="#545861"
              onPress={() => setSkip({ ...skip, [b.id]: true })}
            />
          </View>
        );
      })}
    </Sheet>
  );
}

/** Semaine type proposée pour une semaine vide (blocs fantômes). */
export function proposalFor(
  monday: string,
): { name: string; ghosts: Block[] } | null {
  const st = useStore.getState();
  const tpl =
    st.weekTemplates.find((t) => t.id === st.settings.defaultWeekTemplateId) ||
    st.weekTemplates[0];
  if (!tpl) return null;
  const days = weekDays(monday);
  return {
    name: tpl.name,
    ghosts: days.flatMap((iso, i) =>
      tpl.days[i].map((it) => ({
        ...it,
        id: `ghost-${iso}-${it.start}-${it.kind}-${it.routineId}`,
        date: iso,
      })),
    ),
  };
}

export const weekIndexOf = (iso: string) => weekdayIndex(iso);
export const nextMonday = (iso: string) => addDays(mondayOf(iso), 7);

/* ---------- Dupliquer sans geste (vue liste, lecteur d'écran) ---------- */

export function CopySheet({ blockId }: { blockId: string }) {
  const { blocks, routines } = useStore.getState();
  const src = blocks.find((b) => b.id === blockId);
  const [picked, setPicked] = useState<string[]>([]);
  if (!src) return null;
  const week = weekDays(mondayOf(src.date)).filter((d) => d !== src.date);
  const next = weekDays(addDays(mondayOf(src.date), 7));
  const name = blockName(src, routines);
  const toggle = (d: string) =>
    setPicked(
      picked.includes(d) ? picked.filter((x) => x !== d) : [...picked, d],
    );
  const copy = () => {
    const { blocks: all, commit } = useStore.getState();
    let out = all;
    for (const d of picked)
      out = placeBlock(out, {
        ...src,
        id: uid(),
        date: d,
        locked: undefined,
        skipped: false,
      });
    commit(out);
    closeSheet();
    say(
      picked.length === 1
        ? `Copié sur ${dayLabel(picked[0])}`
        : `Copié sur ${picked.length} jours`,
    );
  };
  return (
    <Sheet
      title={`Dupliquer « ${name} »`}
      footer={
        <Btn
          label={
            picked.length
              ? `Copier sur ${picked.length} jour${picked.length > 1 ? "s" : ""}`
              : "Choisis au moins un jour"
          }
          disabled={!picked.length}
          onPress={copy}
        />
      }
    >
      <Text style={{ color: C.ink2, fontSize: 14 }}>
        {fmtRange(src.start, src.end)}, aux mêmes heures. Les blocs déjà posés
        sont rognés comme dans la grille, sauf ceux qui sont verrouillés.
      </Text>
      <Label>Cette semaine</Label>
      <View>
        {week.map((d) => (
          <Check
            key={d}
            label={dayLabel(d).replace(/^./, (c) => c.toUpperCase())}
            on={picked.includes(d)}
            onPress={() => toggle(d)}
          />
        ))}
      </View>
      <Label>Semaine suivante</Label>
      <View>
        {next.map((d) => (
          <Check
            key={d}
            label={dayLabel(d).replace(/^./, (c) => c.toUpperCase())}
            on={picked.includes(d)}
            onPress={() => toggle(d)}
          />
        ))}
      </View>
    </Sheet>
  );
}


/* ---------- Ajouter dans l'onglet Routines : une séance ou un ponctuel ---------- */

export function AddChoice({
  when,
  routines,
  current,
  onSession,
  onEvent,
}: {
  when: string;
  routines: Routine[];
  current: string | null;
  onSession: (routineId: string) => void;
  onEvent: () => void;
}) {
  const [rid, setRid] = useState(current ?? routines[0]?.id ?? null);
  const r = routines.find((x) => x.id === rid);
  const go = (f: () => void) => {
    closeSheet();
    setTimeout(f, 0);
  };
  return (
    <Sheet title={`Ajouter · ${when}`}>
      {r ? (
        <>
          <MenuItem label={`Séance de ${r.name}`} sub="Compte dans sa jauge" onPress={() => go(() => onSession(r.id))} />
          {routines.length > 1 ? (
            <Row wrap gap={6}>
              {routines.map((x) => (
                <Chip key={x.id} label={x.name} color={ROUTINE_COLORS[x.color].main} a11y={`Séance de ${x.name}`} on={x.id === rid} onPress={() => setRid(x.id)} />
              ))}
            </Row>
          ) : null}
        </>
      ) : null}
      <MenuItem label="Ponctuel" sub="Un rendez-vous fixe, verrouillé d’office" onPress={() => go(onEvent)} />
      <Text style={{ color: C.ink3, fontSize: 13 }}>Les indisponibilités se posent dans l’onglet Indispo.</Text>
    </Sheet>
  );
}
