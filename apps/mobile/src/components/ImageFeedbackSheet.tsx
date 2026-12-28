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
import { useKeyboardState } from "react-native-keyboard-controller";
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
  readonly width: number;
  readonly points: string;
}

interface View2D {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

const FIT: View2D = { scale: 1, x: 0, y: 0 };
const MAX_ZOOM = 8;

interface Pinch {
  readonly distance: number;
  /** The frame point under the fingers' midpoint when the pinch began. */
  readonly anchor: { readonly x: number; readonly y: number };
}

type Touches = GestureResponderEvent["nativeEvent"]["touches"];

/** What part of an image is on screen: the zoom over fitting it, and the image point centered. */
export interface ImageViewport {
  readonly zoom: number;
  /** Fractions of the image's width and height. */
  readonly centerX: number;
  readonly centerY: number;
}

const DOUBLE_TAP_MS = 300;

/** Keeps a zoomed image covering the frame, so panning cannot slide it out of view. */
function clampView(view: View2D, frame: { width: number; height: number }): View2D {
  if (view.scale <= 1) return FIT;
  const maxX = ((view.scale - 1) * frame.width) / 2;
  const maxY = ((view.scale - 1) * frame.height) / 2;
  return {
    scale: view.scale,
    x: Math.min(maxX, Math.max(-maxX, view.x)),
    y: Math.min(maxY, Math.max(-maxY, view.y)),
  };
}

function spread(touches: Touches) {
  const [a, b] = [touches[0]!, touches[1]!];
  return {
    distance: Math.hypot(a.locationX - b.locationX, a.locationY - b.locationY),
    mid: { x: (a.locationX + b.locationX) / 2, y: (a.locationY + b.locationY) / 2 },
  };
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
  /** Opens on the part of the image the viewer showed. */
  readonly initialView?: ImageViewport;
}) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState<LayoutRectangle | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [strokes, setStrokes] = useState<readonly Stroke[]>([]);
  const [color, setColor] = useState<string>(INK[0]);
  // The hand drags and zooms with one finger; the S Pen draws whichever tool is picked.
  const [panning, setPanning] = useState(true);
  const penDown = useRef(false);
  const dragging = useRef<{ x: number; y: number; from: View2D } | null>(null);
  const lastTap = useRef(0);
  const [note, setNote] = useState("");
  // The library tracks the keyboard inside Modal windows; React Native's Keyboard events do not.
  const keyboard = useKeyboardState((state) => (state.isVisible ? state.height : 0));
  const [busy, setBusy] = useState(false);
  const svg = useRef<Svg>(null);
  const drawing = useRef<string | null>(null);
  const pinch = useRef<Pinch | null>(null);
  // Null until the user moves the image: the view the sheet opened on.
  const [zoomState, setZoom] = useState<View2D | null>(null);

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

  const frame = box && size ? fitImage(box, size) : null;
  const initial = props.initialView;
  const zoom =
    zoomState ??
    (frame && initial
      ? clampView(
          {
            scale: initial.zoom,
            x: initial.zoom * frame.width * (0.5 - initial.centerX),
            y: initial.zoom * frame.height * (0.5 - initial.centerY),
          },
          frame,
        )
      : FIT);
  // Frame point (unzoomed) under a point in the box; the zoom scales around the frame's center.
  const toFrame = (x: number, y: number) => {
    if (!frame) return { x: 0, y: 0 };
    const cx = frame.left + frame.width / 2;
    const cy = frame.top + frame.height / 2;
    return {
      x: (x - cx - zoom.x) / zoom.scale + frame.width / 2,
      y: (y - cy - zoom.y) / zoom.scale + frame.height / 2,
    };
  };
  const toImage = (x: number, y: number) => {
    if (!frame || !size) return "0 0";
    const at = toFrame(x, y);
    return `${Math.round((at.x * size.width) / frame.width)} ${Math.round((at.y * size.height) / frame.height)}`;
  };
  const baseWidth = size ? Math.max(size.width, size.height) / 160 : 4;

  const startTouch = (event: GestureResponderEvent) => {
    Keyboard.dismiss();
    if (event.nativeEvent.touches.length > 1) return;
    if (panning && !penDown.current) {
      const { locationX: x, locationY: y, timestamp } = event.nativeEvent;
      if (timestamp - lastTap.current < DOUBLE_TAP_MS) {
        lastTap.current = 0;
        return zoomAround(x, y);
      }
      lastTap.current = timestamp;
      dragging.current = { x, y, from: zoom };
      return;
    }
    const at = toImage(event.nativeEvent.locationX, event.nativeEvent.locationY);
    const stroke = {
      id: event.nativeEvent.timestamp,
      color,
      width: baseWidth / zoom.scale,
      points: `M${at} L${at}`,
    };
    drawing.current = stroke.points;
    setStrokes((current) => [...current, stroke]);
  };
  const moveTouch = (event: GestureResponderEvent) => {
    const { touches } = event.nativeEvent;
    if (touches.length > 1) return pinchTo(touches);
    const drag = dragging.current;
    if (drag && frame) {
      const { locationX, locationY } = event.nativeEvent;
      return setZoom(
        clampView(
          {
            ...drag.from,
            x: drag.from.x + locationX - drag.x,
            y: drag.from.y + locationY - drag.y,
          },
          frame,
        ),
      );
    }
    if (drawing.current === null) return;
    drawing.current += ` L${toImage(event.nativeEvent.locationX, event.nativeEvent.locationY)}`;
    const points = drawing.current;
    setStrokes((current) => [...current.slice(0, -1), { ...current[current.length - 1]!, points }]);
  };
  // A second finger turns the gesture into zoom and pan, dropping the stroke it began.
  const pinchTo = (touches: Touches) => {
    if (!frame) return;
    const { distance, mid } = spread(touches);
    if (pinch.current === null) {
      dragging.current = null;
      lastTap.current = 0;
      if (drawing.current !== null) setStrokes((current) => current.slice(0, -1));
      drawing.current = null;
      pinch.current = { distance: distance / zoom.scale, anchor: toFrame(mid.x, mid.y) };
      return;
    }
    const scale = Math.min(MAX_ZOOM, Math.max(1, distance / pinch.current.distance));
    setZoom(zoomedAt(scale, pinch.current.anchor, mid));
  };
  // The view at `scale` that puts the frame point `anchor` under the box point `at`.
  const zoomedAt = (
    scale: number,
    anchor: { x: number; y: number },
    at: { x: number; y: number },
  ): View2D =>
    frame
      ? clampView(
          {
            scale,
            x: at.x - frame.left - frame.width / 2 - scale * (anchor.x - frame.width / 2),
            y: at.y - frame.top - frame.height / 2 - scale * (anchor.y - frame.height / 2),
          },
          frame,
        )
      : FIT;
  const zoomAround = (x: number, y: number) => {
    if (zoom.scale > 1) return setZoom(FIT);
    setZoom(zoomedAt(2, toFrame(x, y), { x, y }));
  };
  const endTouch = () => {
    drawing.current = null;
    dragging.current = null;
    penDown.current = false;
    pinch.current = null;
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Move and zoom`}
            accessibilityState={{ selected: panning }}
            onPress={() => setPanning(true)}
            className="size-10 items-center justify-center rounded-full"
            style={{ backgroundColor: panning ? "rgba(255,255,255,0.25)" : undefined }}
          >
            <SymbolView name="hand.raised" size={20} tintColor="#ffffff" type="monochrome" />
          </Pressable>
          {INK.map((ink) => (
            <Pressable
              key={ink}
              accessibilityRole="button"
              accessibilityLabel={gt`Pen color`}
              accessibilityState={{ selected: !panning && ink === color }}
              onPress={() => {
                setColor(ink);
                setPanning(false);
              }}
              className="size-10 items-center justify-center"
            >
              <View
                className="size-6 rounded-full"
                style={{
                  backgroundColor: ink,
                  borderWidth: !panning && ink === color ? 3 : 0,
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
        <View
          className="flex-1 overflow-hidden"
          onLayout={(event) => {
            const next = event.nativeEvent.layout;
            setBox(next);
            // The keyboard shrinks the box; keep the same part of the image in view.
            if (!frame || !size || !zoomState) return;
            const resized = fitImage(next, size);
            const ratio = resized.width / frame.width;
            setZoom(
              clampView(
                { scale: zoomState.scale, x: zoomState.x * ratio, y: zoomState.y * ratio },
                resized,
              ),
            );
          }}
          onPointerDown={(event) => {
            penDown.current = event.nativeEvent.pointerType === "pen";
          }}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={startTouch}
          onResponderMove={moveTouch}
          onResponderRelease={endTouch}
          onResponderTerminate={endTouch}
        >
          {frame && size ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: frame.left,
                top: frame.top,
                width: frame.width,
                height: frame.height,
                transform: [{ translateX: zoom.x }, { translateY: zoom.y }, { scale: zoom.scale }],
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
                    strokeWidth={stroke.width}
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
          style={{ paddingBottom: Math.max(keyboard, insets.bottom) + 8 }}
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
