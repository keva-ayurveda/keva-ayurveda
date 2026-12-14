import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, View, useWindowDimensions } from 'react-native';
import { brand, welcomeSlides } from '../../brand';
import { makeStyles, useTheme } from '../../theme';
import { Button, Eyebrow, Icon, Screen, Text, type IconName } from '../../ui';

const useStyles = makeStyles((t) => ({
  top: { alignItems: 'center', paddingTop: t.space.lg },
  mark: { width: 56, height: 56, borderRadius: 28 },
  slide: { paddingHorizontal: t.space.xl, justifyContent: 'center', gap: t.space.lg },
  art: {
    width: 120,
    height: 120,
    borderRadius: t.radius.card,
    backgroundColor: t.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: t.space.lg,
  },
  dots: { flexDirection: 'row', gap: t.space.xs, justifyContent: 'center', paddingVertical: t.space.lg },
  dot: { height: 6, width: 6, borderRadius: 3, backgroundColor: t.colors.borderStrong },
  dotOn: { width: 22, backgroundColor: t.colors.inverse },
}));

export function WelcomeCarousel({ onStart }: { onStart: () => void }) {
  const t = useTheme();
  const s = useStyles();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const list = useRef<FlatList>(null);
  const touched = useRef(false);

  useEffect(() => {
    const id = setInterval(() => {
      if (touched.current) return;
      setIndex((i) => {
        const next = (i + 1) % welcomeSlides.length;
        list.current?.scrollToIndex({ index: next, animated: true });
        return next;
      });
    }, 4000);
    return () => clearInterval(id);
  }, []);

  return (
    <Screen
      scroll={false}
      padded={false}
      footer={
        <>
          <Button label="Get started" icon="arrowRight" block onPress={onStart} />
          <Text variant="meta" tone="muted" align="center">
            {brand.hours}
          </Text>
        </>
      }
    >
      <View style={s.top}>
        <Image source={require('../../../assets/images/keva-mark.png')} style={s.mark} accessibilityLabel={brand.name} />
      </View>
      <FlatList
        ref={list}
        data={welcomeSlides}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(item) => item.title}
        onScrollBeginDrag={() => (touched.current = true)}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item }) => (
          <View style={[s.slide, { width }]}>
            <View style={s.art}>
              <Icon name={item.icon as IconName} size={48} tone="accentText" strokeWidth={1.4} />
            </View>
            <Eyebrow>{item.eyebrow}</Eyebrow>
            <Text variant="display">{item.title}</Text>
            <Text variant="lead" tone="muted">
              {item.body}
            </Text>
          </View>
        )}
      />
      <View style={s.dots} accessibilityRole="adjustable" accessibilityLabel={`Slide ${index + 1} of ${welcomeSlides.length}`}>
        {welcomeSlides.map((slide, i) => (
          <Pressable
            key={slide.title}
            hitSlop={8}
            onPress={() => {
              touched.current = true;
              setIndex(i);
              list.current?.scrollToIndex({ index: i, animated: true });
            }}
          >
            <View style={[s.dot, i === index && s.dotOn, { marginTop: t.space.xxs }]} />
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
