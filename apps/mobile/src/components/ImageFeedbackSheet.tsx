import { File, Paths } from "expo-file-system";
import { useGT } from "gt-react-native";
import { useEffect, useRef, useState } from "react";
import {
  Image as RNImage,
  Keyboard,
  Modal,
  Pressable,
  View,
  type GestureResponderEvent,
  type LayoutRectangle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Image as SvgImage, Path } from "react-native-svg";

import * as Dialog from "./ui/Dialog";
import { SymbolView } from "./ui/AppSymbol";
import { AppText as Text, AppTextInput as TextInput } from "./ui/AppText";
import type { AttachPreviewFile } from "../lib/mediaActionsSource";

const INK = ["#ff3b30", "#ffd60a", "#32d7ff"] as const;

interface Stroke {
  readonly id: number;
  readonly color: string;
  readonly points: string;
}

/** Fits the image inside the box, keeping its shape. */
function fitImage(box: LayoutRectangle, size: { width: number; height: number }) {
  const scale = Math.min(box.width / size.width, box.height / size.height);
  const width = size.width * scale;
  const height = size.height * scale;
  return { left: (box.width - width) / 2, top: (box.height - height) / 2, width, height };
}

/**
 * Full screen over the image viewer: a note on one image, and pen marks drawn over it.
 * The note goes into the chat draft; a marked-up copy is attached to it.
 */
export function ImageFeedbackSheet(props: {
  readonly uri: string;
  readonly name: string;
  readonly onAddNote: (note: string) => void;
  readonly onAttachFile: AttachPreviewFile;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState<LayoutRectangle | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [strokes, setStrokes] = useState<readonly Stroke[]>([]);
  const [color, setColor] = useState<string>(INK[0]);
  const [note, setNote] = useState("");
  const [keyboard, setKeyboard] = useState(0);
  const [busy, setBusy] = useState(false);
  const svg = useRef<Svg>(null);
  const drawing = useRef<string | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the image's pixel size from the platform
  useEffect(() => {
    let live = true;
    RNImage.getSize(props.uri, (width, height) => {
      if (live) setSize({ width, height });
    });
    return () => {
      live = false;
    };
  }, [props.uri]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the note bar above the keyboard inside this window
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", (event) =>
      setKeyboard(event.endCoordinates.height),
    );
    const hidden = Keyboard.addListener("keyboardDidHide", () => setKeyboard(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  const frame = box && size ? fitImage(box, size) : null;
  const toImage = (x: number, y: number) =>
    frame && size
      ? `${Math.round((x * size.width) / frame.width)} ${Math.round((y * size.height) / frame.height)}`
      : "0 0";

  const startStroke = (event: GestureResponderEvent) => {
    Keyboard.dismiss();
    const at = toImage(event.nativeEvent.locationX, event.nativeEvent.locationY);
    const stroke = { id: event.nativeEvent.timestamp, color, points: `M${at} L${at}` };
    drawing.current = stroke.points;
    setStrokes((current) => [...current, stroke]);
  };
  const extendStroke = (event: GestureResponderEvent) => {
    if (drawing.current === null) return;
    drawing.current += ` L${toImage(event.nativeEvent.locationX, event.nativeEvent.locationY)}`;
    const points = drawing.current;
    setStrokes((current) => [...current.slice(0, -1), { ...current[current.length - 1]!, points }]);
  };

  const markedCopy = () =>
    new Promise<string>((resolve) => {
      svg.current!.toDataURL((base64) => resolve(base64));
    });

  const add = async () => {
    const text = note.trim();
    if (!text && strokes.length === 0) return props.onClose();
    setBusy(true);
    try {
      if (strokes.length > 0) {
        const base64 = await markedCopy();
        const stem = props.name.replace(/\.[^.]+$/, "");
        const file = new File(Paths.cache, `${Date.now()}-${stem}-marked.png`);
        file.write(base64, { encoding: "base64" });
        await props.onAttachFile(async () => ({
          uri: file.uri,
          name: `${stem} (marked).png`,
          mimeType: "image/png",
          dispose: () => {
            if (file.exists) file.delete();
          },
        }));
      }
      props.onAddNote(text || gt`see the marked-up copy`);
      props.onClose();
    } catch {
      Dialog.alert(gt`Could not add the drawing`, gt`Try again.`);
      setBusy(false);
    }
  };

  const strokeWidth = size ? Math.max(size.width, size.height) / 160 : 4;

  return (
    <Modal
      animationType="slide"
      onRequestClose={props.onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View className="flex-1 bg-black" style={{ paddingTop: insets.top }}>
        <View className="min-h-14 flex-row items-center gap-2 pl-4 pr-2">
          <Text className="flex-1 font-t3-medium text-base text-white" numberOfLines={1}>
            {props.name}
          </Text>
          {INK.map((ink) => (
            <Pressable
              key={ink}
              accessibilityRole="button"
              accessibilityLabel={gt`Pen color`}
              accessibilityState={{ selected: ink === color }}
              onPress={() => setColor(ink)}
              className="size-10 items-center justify-center"
            >
              <View
                className="size-6 rounded-full"
                style={{
                  backgroundColor: ink,
                  borderWidth: ink === color ? 3 : 0,
                  borderColor: "#ffffff",
                }}
              />
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Undo`}
            disabled={strokes.length === 0}
            onPress={() => setStrokes((current) => current.slice(0, -1))}
            className="size-12 items-center justify-center"
            style={{ opacity: strokes.length === 0 ? 0.4 : 1 }}
          >
            <SymbolView
              name="arrow.uturn.backward"
              size={20}
              tintColor="#ffffff"
              type="monochrome"
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Close`}
            onPress={props.onClose}
            className="size-12 items-center justify-center"
          >
            <SymbolView name="xmark" size={20} tintColor="#ffffff" type="monochrome" />
          </Pressable>
        </View>
        <View className="flex-1" onLayout={(event) => setBox(event.nativeEvent.layout)}>
          {frame && size ? (
            <View
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={startStroke}
              onResponderMove={extendStroke}
              onResponderRelease={() => {
                drawing.current = null;
              }}
              style={{
                position: "absolute",
                left: frame.left,
                top: frame.top,
                width: frame.width,
                height: frame.height,
              }}
            >
              <Svg
                ref={svg}
                width={frame.width}
                height={frame.height}
                viewBox={`0 0 ${size.width} ${size.height}`}
              >
                <SvgImage href={{ uri: props.uri }} width={size.width} height={size.height} />
                {strokes.map((stroke) => (
                  <Path
                    key={stroke.id}
                    d={stroke.points}
                    stroke={stroke.color}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                ))}
              </Svg>
            </View>
          ) : null}
        </View>
        <View
          className="flex-row items-end gap-2 bg-black/80 px-3 pt-2"
          style={{ paddingBottom: (keyboard || insets.bottom) + 8 }}
        >
          <TextInput
            className="max-h-32 min-h-11 flex-1 rounded-2xl bg-white/15 px-4 py-2.5 text-base text-white"
            placeholder={gt`Your note on this image`}
            value={note}
            onChangeText={setNote}
            multiline
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Add to message`}
            disabled={busy}
            onPress={() => void add()}
            className="h-11 flex-row items-center justify-center rounded-full bg-white px-4"
            style={{ opacity: busy ? 0.5 : 1 }}
          >
            <Text className="font-t3-medium text-black">{gt`Add`}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
