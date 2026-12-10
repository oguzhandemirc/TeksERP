// =============================================================================
// Tekrar basma adedi ayar paneli — "Bu işten çıkanlar" satırının altında açılır
// (yazıcı tuşuna basılı tutunca). Kural: `reprintCopies.ts`.
// • −/+ birincil giriş (56dp); sayı alanı otomatik odaklanmaz — klavye paneli örtmesin.
// • "Kaydet" birincil; "Kaydet ve bas" yırtık etiketi tek dokunuşta basar;
//   tercih varken "Varsayılana dön" sistem adedine çeker.
// =============================================================================
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, IconButton, Text, TextInput } from 'react-native-paper';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';

import { durations } from '../../../theme/motion';
import { palette } from '../../../theme/tokens';
import { REPRINT_COPIES_MAX, REPRINT_COPIES_MIN, checkCopiesInput, sanitizeCopiesText, stepCopies } from './reprintCopies';

const BLUE = palette.blue[800];
const ERROR = palette.red[600];

export interface ReprintCopiesPanelProps {
  /** Açılış değeri — o an kısa dokunuşun bastığı adet. */
  initial: number;
  /** Sistem adedi ("Varsayılana dön" etiketi). */
  systemCopies: number;
  hasUserPref: boolean;
  saving: boolean;
  /** `copies=null` → tercihi kaldır. `andPrint` → kaydettikten sonra bu topu bas. */
  onSave: (copies: number | null, andPrint: boolean) => void;
  onClose: () => void;
}

function CopiesStepper({ text, setText, valid, value, initial }: {
  text: string;
  setText: React.Dispatch<React.SetStateAction<string>>;
  valid: boolean;
  value: number | null;
  initial: number;
}) {
  const step = (d: number) => setText((t) => stepCopies(t, d, initial));
  return (
    <>
      <IconButton
        icon="minus"
        size={28}
        mode="contained-tonal"
        containerColor={palette.blue[50]}
        iconColor={BLUE}
        disabled={value === REPRINT_COPIES_MIN}
        onPress={() => step(-1)}
        style={s.stepBtn}
        accessibilityLabel="Bir azalt"
        testID="reprint-copies-minus"
      />
      <TextInput
        mode="outlined"
        value={text}
        onChangeText={(t) => setText(sanitizeCopiesText(t))}
        keyboardType="number-pad"
        maxLength={2}
        selectTextOnFocus
        style={s.input}
        contentStyle={s.inputContent}
        outlineColor={valid ? palette.slate[300] : ERROR}
        activeOutlineColor={valid ? BLUE : ERROR}
        accessibilityLabel="Tekrar basma adedi"
        testID="reprint-copies-input"
      />
      <IconButton
        icon="plus"
        size={28}
        mode="contained-tonal"
        containerColor={palette.blue[50]}
        iconColor={BLUE}
        disabled={value === REPRINT_COPIES_MAX}
        onPress={() => step(1)}
        style={s.stepBtn}
        accessibilityLabel="Bir artır"
        testID="reprint-copies-plus"
      />
    </>
  );
}

export default function ReprintCopiesPanel({ initial, systemCopies, hasUserPref, saving, onSave, onClose }: ReprintCopiesPanelProps) {
  const [text, setText] = useState(String(initial));
  const check = checkCopiesInput(text);
  const canSave = check.ok && !saving;
  const n = check.ok ? check.copies : null;

  return (
    <Animated.View
      entering={FadeInDown.duration(durations.fast)}
      exiting={FadeOutUp.duration(durations.instant)}
      style={s.wrap}
      testID="reprint-copies-panel"
    >
      <View style={s.head}>
        <Text style={s.title}>Tekrar basma adedi</Text>
        <Text style={s.sub}>yalnız senin için</Text>
        <View style={{ flex: 1 }} />
        <IconButton icon="close" size={24} onPress={onClose} style={s.closeBtn} accessibilityLabel="Adet ayarını kapat" testID="reprint-copies-close" />
      </View>

      <View style={s.row}>
        <CopiesStepper text={text} setText={setText} valid={check.ok} value={n} initial={initial} />
        <Button
          mode="contained"
          buttonColor={BLUE}
          disabled={!canSave}
          loading={saving}
          onPress={() => n != null && onSave(n, false)}
          style={s.saveBtn}
          contentStyle={s.btnContent}
          labelStyle={s.btnLabel}
          testID="reprint-copies-save"
        >
          Kaydet
        </Button>
      </View>

      <View style={s.row}>
        <Button
          mode="outlined"
          icon="printer"
          textColor={BLUE}
          disabled={!canSave}
          onPress={() => n != null && onSave(n, true)}
          style={s.secondaryBtn}
          contentStyle={s.btnContent}
          labelStyle={s.btnLabel}
          testID="reprint-copies-save-print"
        >
          Kaydet ve bas
        </Button>
        {hasUserPref ? (
          <Button
            mode="text"
            textColor={palette.slate[600]}
            disabled={saving}
            onPress={() => onSave(null, false)}
            contentStyle={s.btnContent}
            testID="reprint-copies-reset"
          >
            {`Varsayılana dön (×${systemCopies})`}
          </Button>
        ) : null}
      </View>

      <Text style={[s.note, !check.ok && s.noteError]} testID="reprint-copies-note" accessibilityLiveRegion="polite">
        {check.ok
          ? `${REPRINT_COPIES_MIN}–${REPRINT_COPIES_MAX} adet · sistem adedi ×${systemCopies} · kesim baskısını etkilemez`
          : check.reason}
      </Text>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: {
    backgroundColor: palette.blue[50],
    borderTopWidth: 1,
    borderTopColor: palette.blue[100],
    paddingHorizontal: 10,
    paddingBottom: 8,
    gap: 6,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  title: { fontSize: 14, fontWeight: '800', color: BLUE },
  sub: { fontSize: 12, color: palette.slate[500], fontWeight: '600' },
  closeBtn: { margin: 0, width: 48, height: 48 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  stepBtn: { margin: 0, width: 56, height: 56, borderRadius: 12 },
  input: { width: 72, height: 56, backgroundColor: palette.white },
  inputContent: { fontSize: 24, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'], paddingHorizontal: 0 },
  saveBtn: { flexGrow: 1, borderRadius: 12 },
  secondaryBtn: { flexGrow: 1, borderRadius: 12, borderColor: BLUE },
  btnContent: { height: 56 },
  btnLabel: { fontSize: 15, fontWeight: '800' },
  note: { fontSize: 12, color: palette.slate[500] },
  noteError: { color: ERROR, fontWeight: '700' },
});
