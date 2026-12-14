import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { useShareIntent } from 'expo-share-intent';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { extractAxioLink } from '../../../shared/axioLink';
import { answerReview, getReview, importFile, importUrl, recomputeRegulars, type ImportResult, type ReviewItem } from '../../src/api';
import { useSession } from '../../src/session';
import { fonts, usePalette } from '../../src/theme';
import { Card, formatInr, MainButton, Muted, Screen } from '../../src/ui';

export default function ImportScreen() {
  const colors = usePalette();
  const router = useRouter();
  const { jwt, me } = useSession();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clipboardUrl, setClipboardUrl] = useState<string | null>(null);

  useEffect(() => {
    Clipboard.getStringAsync().then((text) => {
      const link = extractAxioLink(text);
      if (link) setClipboardUrl(link);
    }).catch(() => {});
    if (!jwt) return;
    getReview(jwt).then((body) => setItems(body.items)).catch(() => {});
  }, [jwt]);

  useEffect(() => {
    if (!hasShareIntent || !jwt) return;
    const text = `${shareIntent?.webUrl || ''} ${shareIntent?.text || ''}`;
    const link = extractAxioLink(text);
    const file = shareIntent?.files?.[0];
    if (link) void run(() => importUrl(jwt, link));
    else if (file?.path) {
      void run(() => importFile(jwt, {
        uri: file.path,
        name: file.fileName || 'axio-export',
        type: file.mimeType || 'application/octet-stream',
      }));
    }
    resetShareIntent();
  }, [hasShareIntent, jwt, resetShareIntent, shareIntent]);

  const run = async (work: () => Promise<ImportResult>) => {
    if (!jwt) return;
    setBusy(true);
    setError(null);
    try {
      const body = await work();
      setResult(body);
      try {
        await recomputeRegulars(jwt);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Imported, but regulars were not refreshed.');
      }
      const open = await getReview(jwt);
      setItems(open.items);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Import failed. Nothing already saved was changed.');
    } finally {
      setBusy(false);
    }
  };

  const pick = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'application/pdf', 'text/plain'], copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets[0] || !jwt) return;
    const file = picked.assets[0];
    await run(() => importFile(jwt, { uri: file.uri, name: file.name, type: file.mimeType || 'application/octet-stream' }));
  };

  const answer = async (item: ReviewItem, choice: string) => {
    if (!jwt) return;
    try {
      await answerReview(jwt, item.id, choice, true);
      setItems((current) => current.filter((row) => row.id !== item.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'That answer was not saved.');
    }
  };

  return (
    <Screen action={<MainButton label={busy ? 'Importing…' : 'Finish import'} busy={busy} onPress={() => router.back()} />}>
      <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 28 }}>Import</Text>
      <Muted>{me?.user.name ?? ''}</Muted>
      {clipboardUrl ? (
        <Card>
          <Muted>Axio link on the clipboard</Muted>
          <MainButton label="Import this link" busy={busy} onPress={() => jwt && void run(() => importUrl(jwt, clipboardUrl))} />
        </Card>
      ) : null}
      <Card>
        <Pressable accessibilityRole="button" onPress={() => void pick()} disabled={busy}>
          <Text style={{ color: colors.ink, fontFamily: fonts.label, fontSize: 16 }}>Choose a CSV or PDF</Text>
          <Muted>From Downloads, or a file shared from email.</Muted>
        </Pressable>
      </Card>
      {error ? <Text style={{ color: colors.coral, fontFamily: fonts.body }}>{error}</Text> : null}
      {result ? (
        <Card>
          <Muted>{result.range_from && result.range_to ? `${result.range_from} – ${result.range_to}` : 'Axio report'}</Muted>
          <Text style={{ color: colors.ink, fontFamily: fonts.label, fontSize: 16 }}>{result.summary}</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Stat n={result.rows_read} label="rows read" />
            <Stat n={result.rows_new} label="new" />
            <Stat n={result.rows_updated} label="updated" />
          </View>
        </Card>
      ) : <Muted>Share an Axio link or file, paste a link, or pick a CSV or PDF from Downloads.</Muted>}
      {items.length ? <Text style={{ color: colors.muted, fontFamily: fonts.label }}>Check these ({items.length} left)</Text> : null}
      {items.map((item) => (
        <Card key={item.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.ink, fontFamily: fonts.label, flex: 1 }}>{item.payee}</Text>
            <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{formatInr(item.amount)}</Text>
          </View>
          <Muted>{item.prompt}</Muted>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {item.options.map((option) => (
              <Pressable key={option} onPress={() => void answer(item, option)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.raised }}>
                <Text style={{ color: colors.ink, fontFamily: fonts.label, fontSize: 13 }}>{option}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      ))}
    </Screen>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  const colors = usePalette();
  return (
    <View>
      <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 22 }}>{n}</Text>
      <Muted>{label}</Muted>
    </View>
  );
}
