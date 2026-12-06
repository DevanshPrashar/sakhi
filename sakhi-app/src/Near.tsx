import { Linking, StyleSheet, Text, View } from 'react-native';
import { mapsUrl, type Near } from './api';
import { c, f } from './theme';
import { Icon, PressScale, useLang } from './ui';

// Her nearest government centres: a sub-centre (the ANM's), a PHC, and a CHC or government hospital (where a
// delivery or an emergency goes). Distances are straight lines from her pincode, so "lagbhag".
// The list is OpenStreetMap's (ODbL): the credit line always shows.

const T = {
  en: {
    kind: { sub: 'Sub-centre, ANM didi', phc: 'PHC, government doctor', chc: 'CHC, government hospital', hospital: 'Government hospital' },
    km: (n: number) => `about ${n} km`,
    way: 'Directions',
    approx: 'Estimated from your pincode area.',
  },
  hi: {
    kind: { sub: 'सब-सेंटर, एएनएम दीदी', phc: 'पीएचसी, सरकारी डॉक्टर', chc: 'सीएचसी, सरकारी अस्पताल', hospital: 'सरकारी अस्पताल' },
    km: (n: number) => `लगभग ${n} किमी`,
    way: 'रास्ता',
    approx: 'आपके पिनकोड के इलाक़े के अंदाज़ से।',
  },
};

// `directions`: the Raasta button. Madad keeps it (an emergency may need the way); the first run only lists them.
export default function NearList({ near, directions = true }: { near: Near; directions?: boolean }) {
  const lang = useLang();
  const t = T[lang];
  return (
    <View style={s.wrap}>
      <View style={s.card}>
        {near.places.map((p, i) => (
          <View key={p.group} style={[s.row, i > 0 && s.rowLine]}>
            <View style={s.fill}>
              <Text style={s.kind}>{t.kind[p.kind]}</Text>
              <Text style={s.name}>{p.name}</Text>
              <Text style={s.km}>{t.km(p.km)}</Text>
            </View>
            {directions && (
              <PressScale onPress={() => Linking.openURL(mapsUrl(p)).catch(() => {})} role="link"
                label={`${t.way}: ${p.name}`} style={s.way}>
                <Icon name="chevron" size={18} color={c.tealInk} />
                <Text style={s.wayText}>{t.way}</Text>
              </PressScale>
            )}
          </View>
        ))}
      </View>
      <Text style={s.note}>
        {near.approx ? `${t.approx} ` : ''}
        {near.credit}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 6 },
  fill: { flex: 1 },
  card: {
    backgroundColor: c.card, borderRadius: 16, paddingHorizontal: 16,
    shadowColor: c.rose, shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowLine: { borderTopWidth: 1, borderTopColor: c.line },
  kind: { fontFamily: f.regular, fontSize: 14, color: c.muted },
  name: { fontFamily: f.bold, fontSize: 17, lineHeight: 23, color: c.ink },
  km: { fontFamily: f.semi, fontSize: 14, color: c.roseD },
  way: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 2, minHeight: 48, paddingHorizontal: 14,
    borderRadius: 999, backgroundColor: c.tealL, justifyContent: 'center',
  },
  wayText: { fontFamily: f.bold, fontSize: 15, color: c.tealInk },
  note: { fontFamily: f.regular, fontSize: 12, color: c.muted, paddingHorizontal: 4 },
});
