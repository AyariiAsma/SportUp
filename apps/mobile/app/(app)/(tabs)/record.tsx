import { useEffect } from 'react';
import { Redirect } from 'expo-router';

export default function RecordTabStub() {
  useEffect(() => {}, []);
  return <Redirect href="/(app)/track" />;
}
