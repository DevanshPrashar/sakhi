import { router } from 'expo-router';
import Home from '../../Home';

// ponytail: call-me does nothing until its screen exists.
// Haal-check opens Talk with "Mera haal poochho" already said: the server starts the ten questions (mood.py).
export default function Index() {
  return (
    <Home
      onGo={(to) => {
        if (to === 'talk') router.navigate('/talk');
        if (to === 'sos') router.push('/madad');
        if (to === 'mood') router.navigate({ pathname: '/talk', params: { ask: 'mood' } });
        if (to === 'baby' || to === 'safar' || to === 'sawaal') router.navigate(`/${to}`); // a tile opens its tab
      }}
    />
  );
}
