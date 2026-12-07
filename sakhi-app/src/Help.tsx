// Help that works anywhere in India: a ready message to her trusted person (WhatsApp or SMS, sent from her own phone,
// so she sees every word first) and her nearest government hospital in the phone's maps. Used by Talk (a danger
// sign, a high mood score) and Madad (SOS). The words of the message come from the server (safety.TELL).
import { Linking, StyleSheet, Text, View } from 'react-native';
import { HOSPITAL_MAPS, smsUrl, whatsappUrl, type Tell } from './api';
import { c, f } from './theme';
import { Icon, PressScale, useLang } from './ui';

const T = {
  en: { tell: (who: string) => `Tell ${who}`, sms: 'SMS', hospital: 'Nearest government hospital' },
  hi: { tell: (who: string) => `${who} को बताओ`, sms: 'SMS', hospital: 'सबसे पास का सरकारी अस्पताल' },
};

// `onDark`: on the red danger card, white outlines instead of teal.
export function TellRow({ tell, onDark }: { tell: Tell; onDark?: boolean }) {
  const t = T[useLang()];
  const ink = onDark ? '#FFFFFF' : c.tealInk;
  return (
    <View style={s.wrap}>
      <Text style={[s.title, { color: ink }]}>{t.tell(tell.who)}</Text>
      <View style={s.row}>
        <PressScale onPress={() => Linking.openURL(whatsappUrl(tell))} label={`WhatsApp: ${t.tell(tell.who)}`}
          outer={s.fill} style={[s.btn, onDark ? s.btnDark : s.btnLight]}>
          <Icon name="chat" size={18} color={ink} />
          <Text style={[s.btnText, { color: ink }]}>WhatsApp</Text>
        </PressScale>
        <PressScale onPress={() => Linking.openURL(smsUrl(tell))} label={`${t.sms}: ${t.tell(tell.who)}`}
          outer={s.fill} style={[s.btn, onDark ? s.btnDark : s.btnLight]}>
          <Icon name="chat" size={18} color={ink} />
          <Text style={[s.btnText, { color: ink }]}>{t.sms}</Text>
        </PressScale>
      </View>
    </View>
  );
}

export function HospitalLink({ onDark }: { onDark?: boolean }) {
  const t = T[useLang()];
  const ink = onDark ? '#FFFFFF' : c.tealInk;
  return (
    <PressScale onPress={() => Linking.openURL(HOSPITAL_MAPS)} role="link" label={t.hospital}
      style={[s.btn, s.hospital, onDark ? s.btnDark : s.btnLight]}>
      <Icon name="pin" size={18} color={ink} />
      <Text style={[s.btnText, { color: ink }]}>{t.hospital}</Text>
    </PressScale>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 8, alignSelf: 'stretch' },
  fill: { flex: 1 },
  title: { fontFamily: f.bold, fontSize: 15 },
  row: { flexDirection: 'row', gap: 8 },
  btn: {
    minHeight: 48, borderRadius: 24, borderWidth: 1.5, paddingHorizontal: 14,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  btnLight: { borderColor: c.teal, backgroundColor: c.tealL },
  btnDark: { borderColor: 'rgba(255,255,255,0.85)', backgroundColor: 'rgba(255,255,255,0.12)' },
  btnText: { fontFamily: f.bold, fontSize: 15 },
  hospital: { alignSelf: 'stretch' },
});
