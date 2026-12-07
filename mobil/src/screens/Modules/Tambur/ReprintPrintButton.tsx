// =============================================================================
// "Bu işten çıkanlar" satırının yazıcı tuşu + adet rozeti.
// Kısa dokunuş = tekrar bas; basılı tut = tekrar basma adedi paneli. Rozet
// dokunmadan ne basılacağını söyler: kendi tercihi doluysa koyu, sistem adediyse soluk.
// =============================================================================
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton, Text } from 'react-native-paper';

import { palette } from '../../../theme/tokens';

/** Adet panelini açan basılı tutma süresi. */
export const REPRINT_COPIES_LONG_PRESS_MS = 500;

export default function ReprintPrintButton({
  rollId,
  shown,
  source,
  onPress,
  onLongPress,
}: {
  rollId: string;
  shown: number;
  source: 'user' | 'system';
  onPress: () => void;
  onLongPress: () => void;
}) {
  const user = source === 'user';
  return (
    <View>
      <IconButton
        icon="printer"
        size={26}
        iconColor={palette.blue[800]}
        containerColor={palette.blue[50]}
        mode="contained-tonal"
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={REPRINT_COPIES_LONG_PRESS_MS}
        style={s.btn}
        accessibilityLabel="Etiketi bas"
        accessibilityHint={`${shown} adet basar · Basılı tut: tekrar basma adedini ayarla`}
        testID={`wo-output-print-${rollId}`}
      />
      <View pointerEvents="none" style={[s.badge, user && s.badgeUser]} testID={`wo-output-copies-${rollId}`}>
        <Text style={[s.badgeText, user && s.badgeTextUser]}>×{shown}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  btn: { margin: 0, marginVertical: 4, width: 48, height: 48, borderRadius: 10 },
  badge: {
    position: 'absolute',
    top: 0,
    right: -4,
    minWidth: 22,
    paddingHorizontal: 4,
    borderRadius: 999,
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.blue[100],
    alignItems: 'center',
  },
  badgeUser: { backgroundColor: palette.blue[800], borderColor: palette.blue[800] },
  badgeText: { fontSize: 12, fontWeight: '800', color: palette.blue[800] },
  badgeTextUser: { color: palette.white },
});
