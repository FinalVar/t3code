import { useGT } from "gt-react-native";
import { useId, useState } from "react";
import { Image, Pressable, View } from "react-native";

import { useBarOverlap, useUnadjustedBottomInset } from "../../components/ui/useBarInset";
import { FilePreviewLoading } from "./FilePreviewFeedback";
import { EmptyState } from "../../components/ui/EmptyState";
import { FilePreviewModal, type FilePreviewSource } from "../../components/ui/FilePreviewModal";
import { PresentationSource } from "../../components/ui/NativePresentation";
import { useMediaActions } from "../../state/mediaActions";
import { type MediaActionsSource } from "../../lib/mediaActionsSource";
import { MediaActionsMenu } from "../../components/MediaActionsMenu";
import { useImageLoadRetry } from "../../lib/useImageLoadRetry";

function ResolvedWorkspaceFileImagePreview(props: {
  readonly accessibilityLabel: string;
  readonly uri: string;
  readonly actionsSource?: MediaActionsSource;
  readonly onRetry?: () => void;
}) {
  const gt = useGT();
  const barOverlap = useBarOverlap();
  const load = useImageLoadRetry(props.uri);
  const [loaded, setLoaded] = useState(false);
  const bottomInset = useUnadjustedBottomInset();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [preview, setPreview] = useState<FilePreviewSource | null>(null);
  const sourceIdentifier = useId();
  const mediaActions = useMediaActions(props.actionsSource);
  const imageSource = { uri: props.uri, cache: "force-cache" as const };

  return (
    <View
      className="relative flex-1 bg-subtle"
      style={{ paddingTop: barOverlap, paddingBottom: bottomInset }}
    >
      <MediaActionsMenu media={mediaActions} style={{ flex: 1 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Open full-screen preview of ${{ name: props.accessibilityLabel }}`}
          accessibilityHint={
            mediaActions.actions.length > 0 ? gt`Touch and hold for media actions` : undefined
          }
          disabled={!loaded}
          className="flex-1 p-4 active:bg-subtle-strong"
          onPress={() =>
            setPreview({
              kind: "image",
              uri: props.uri,
              name: props.accessibilityLabel,
              sourceIdentifier,
              actionsSource: props.actionsSource,
            })
          }
        >
          <PresentationSource identifier={sourceIdentifier} style={{ flex: 1 }}>
            <Image
              key={load.attempt}
              accessible={false}
              source={imageSource}
              className="h-full w-full"
              resizeMode="contain"
              onLoad={() => {
                load.onLoad();
                setLoaded(true);
              }}
              onError={(event) => {
                setLoadError(event.nativeEvent.error || gt`The image could not be rendered.`);
                load.onError();
              }}
            />
          </PresentationSource>
        </Pressable>
      </MediaActionsMenu>
      {load.failed ? (
        <View className="absolute inset-0 items-center justify-center bg-card px-6">
          <EmptyState
            title={gt`Image unavailable`}
            detail={loadError ?? gt`The image could not be rendered.`}
            actionLabel={gt`Try again`}
            onAction={() => {
              load.retry();
              props.onRetry?.();
            }}
          />
        </View>
      ) : loaded ? null : (
        <View pointerEvents="none" className="absolute inset-0">
          <FilePreviewLoading message={gt`Preparing image preview...`} background="card" />
        </View>
      )}
      <FilePreviewModal source={preview} onRequestClose={() => setPreview(null)} />
    </View>
  );
}

export function WorkspaceFileImagePreview(props: {
  readonly accessibilityLabel: string;
  readonly uri: string | null;
  readonly actionsSource?: MediaActionsSource;
  /** Signs the file's URL again, for one that expired. */
  readonly onRetry?: () => void;
}) {
  const gt = useGT();
  if (props.uri === null) {
    return <FilePreviewLoading message={gt`Preparing image preview...`} background="card" />;
  }

  return (
    <ResolvedWorkspaceFileImagePreview
      accessibilityLabel={props.accessibilityLabel}
      uri={props.uri}
      actionsSource={props.actionsSource}
      onRetry={props.onRetry}
    />
  );
}
