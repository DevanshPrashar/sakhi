import { router } from 'expo-router';
import Home from '../../Home';

// ponytail: call-me and the mood check do nothing until their screens exist.
export default function Index() {
  return (
    <Home
      onGo={(to) => {
        if (to === 'talk') router.push('/talk');
        if (to === 'sos') router.push('/madad');
      }}
    />
  );
}
