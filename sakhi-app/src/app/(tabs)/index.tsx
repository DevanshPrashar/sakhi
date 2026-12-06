import { router } from 'expo-router';
import Home from '../Home';

// ponytail: only "talk" has a screen so far; the other buttons do nothing until theirs exist.
export default function Index() {
  return <Home onGo={(to) => to === 'talk' && router.push('/talk')} />;
}
