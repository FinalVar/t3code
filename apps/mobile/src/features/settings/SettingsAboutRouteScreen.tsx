import { useAtomValue } from "@effect/atom-react";
import { appCommitUrl, COMMIT_TAP_COUNT } from "@t3tools/client-runtime/app-commit";
import { storeReviewUrl } from "@t3tools/client-runtime/app-store";
import { T, useGT } from "gt-react-native";
import * as Dialog from "../../components/ui/Dialog";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import * as Application from "expo-application";
import Constants from "expo-constants";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { formatBytes } from "@t3tools/shared/formatBytes";
import { commit } from "@t3tools/mobile-build-info";
import { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { useDeadlinePassed } from "../../lib/clock";
import { openStorePage, storePlatform, storeUpdateAtom } from "../app-store/storeUpdate";
import {
  type AppUpdateCheckState,
  registerHiddenUpdateTap,
  runAppUpdateCheck,
} from "../updates/app-updates";
import {
  checkForkRelease,
  downloadAndInstallForkRelease,
  FORK_RELEASE_TAG,
  formatSpeed,
  isForkInstallCancelled,
  isForkSelfUpdateAvailable,
  type ForkDownloadProgress,
} from "../updates/fork-updates";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsScreen } from "./components/SettingsScreen";

export function SettingsAboutRouteScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();

  return (
    <SettingsScreen title={gt`About`}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <AppSettingsSection />
      </ScrollView>
    </SettingsScreen>
  );
}

function AppSettingsSection() {
  const gt = useGT();
  const [checkState, setCheckState] = useState<{
    readonly state: AppUpdateCheckState;
    // "Up to date" is a confirmation that fades back to idle.
    readonly settledUntil: number | null;
  }>({ state: "idle", settledUntil: null });
  const confirmationExpired = useDeadlinePassed(checkState.settledUntil);
  const updateState =
    checkState.state === "current" && confirmationExpired ? "idle" : checkState.state;
  const storeUpdate = useAtomValue(storeUpdateAtom);
  const updateInFlight = useRef(false);
  const hiddenUpdateTapCount = useRef(0);
  const [downloadProgress, setDownloadProgress] = useState<ForkDownloadProgress | null>(null);
  const [commitShown, setCommitShown] = useState(false);

  const version = Constants.expoConfig?.version ?? "0.0.0";
  // Match app.config.ts's production fallback to avoid mislabeling builds as development.
  const variant = (Constants.expoConfig?.extra?.appVariant as string | undefined) ?? "production";
  const variantLabel = variant === "production" ? "" : capitalize(variant);
  // EAS assigns build numbers remotely; only the installed binary knows its own.
  const build = Application.nativeBuildVersion;
  const versionWithBuild = build ? `${version} (${build})` : version;
  const forkSelfUpdate = isForkSelfUpdateAvailable();
  const versionLabel =
    forkSelfUpdate && FORK_RELEASE_TAG
      ? FORK_RELEASE_TAG.replace(/^android-/, "")
      : variantLabel
        ? `${versionWithBuild} · ${variantLabel}`
        : versionWithBuild;
  const busy =
    updateState === "checking" || updateState === "downloading" || updateState === "restarting";

  async function runForkUpdate() {
    if (updateInFlight.current) return;
    updateInFlight.current = true;
    setDownloadProgress(null);
    setCheckState({ state: "checking", settledUntil: null });
    await settlePromise(() =>
      performForkUpdate({
        confirmTitle: gt`Update available`,
        confirmButton: gt`Update`,
        failureTitle: gt`Update failed`,
        onProgress: (progress) => setDownloadProgress(progress),
        onState: (state, settledUntil = null) => setCheckState({ state, settledUntil }),
        onResetProgress: () => setDownloadProgress(null),
      }),
    );
    updateInFlight.current = false;
  }

  async function checkForUpdate() {
    if (forkSelfUpdate) {
      await runForkUpdate();
      return;
    }
    // disabled updates next render; the ref blocks same-frame double taps.
    if (updateInFlight.current) return;
    updateInFlight.current = true;
    // Failures arrive through onFailure; the settled result only matters for unlocking.
    await settlePromise(() =>
      runAppUpdateCheck({
        applyMode: "immediate",
        onFailure: (message) => Dialog.alert(gt`Update failed`, message),
        onStateChange: (state) =>
          setCheckState({
            state,
            settledUntil: state === "current" ? Date.now() + 3000 : null,
          }),
      }),
    );
    updateInFlight.current = false;
  }

  function handleVersionPress() {
    if (updateInFlight.current) return;
    if (forkSelfUpdate) {
      void checkForUpdate();
      return;
    }
    const tap = registerHiddenUpdateTap(hiddenUpdateTapCount.current);
    hiddenUpdateTapCount.current = tap.nextCount;
    if (tap.nextCount === COMMIT_TAP_COUNT) setCommitShown(true);
    if (tap.shouldCheck) {
      void checkForUpdate();
    }
  }

  const downloadLabel =
    updateState === "downloading" && downloadProgress
      ? `${Math.round(downloadProgress.percent)}% · ${formatSpeed(downloadProgress.speedBytesPerSec)}`
      : null;

  const statusLabel =
    updateState === "checking"
      ? gt`Checking…`
      : updateState === "downloading"
        ? (downloadLabel ?? gt`Downloading…`)
        : updateState === "ready"
          ? gt`Update ready`
          : updateState === "restarting"
            ? gt`Restarting…`
            : updateState === "current" && storeUpdate === null
              ? gt`Up to date`
              : forkSelfUpdate
                ? gt`Check for updates`
                : null;

  const versionRow = (
    // Fork: laid out like the SettingsRows above it (see ListRowLayout).
    <View className="min-h-14 justify-center gap-2 px-4 py-3">
      <View className="flex-row items-center gap-3">
        <View className="size-6 items-center justify-center">
          <SymbolView
            name={forkSelfUpdate ? "arrow.down.circle" : "info.circle"}
            size={24}
            tintColorClassName="accent-icon"
            type="monochrome"
            weight="regular"
          />
        </View>
        <Text textRole="body" className="flex-1 text-foreground">
          {forkSelfUpdate ? <T>Updates</T> : <T>Version</T>}
        </Text>
        <View className="items-end">
          <Text textRole="footnote" className="text-foreground-muted">
            {versionLabel}
          </Text>
          {statusLabel ? (
            <Text className="text-xs tabular-nums text-foreground-muted/70">{statusLabel}</Text>
          ) : null}
        </View>
      </View>
      {updateState === "downloading" && downloadProgress ? (
        <View className="h-1.5 flex-row overflow-hidden rounded-full bg-subtle">
          <View
            className="h-full rounded-full bg-foreground"
            style={{ flex: Math.min(100, Math.max(0, downloadProgress.percent)) }}
          />
          <View style={{ flex: Math.max(0, 100 - downloadProgress.percent) }} />
        </View>
      ) : null}
    </View>
  );

  return (
    <SettingsSection title={gt({ context: "settings section about this mobile app" })`App`}>
      {storeUpdate === null ? null : (
        <SettingsRow
          icon="arrow.down.circle"
          label={gt`Update available`}
          onPress={openStorePage}
        />
      )}
      {forkSelfUpdate ? null : (
        <SettingsRow
          icon="star"
          label={gt`Rate T3 Code`}
          onPress={() => void tryOpenExternalUrl(storeReviewUrl(storePlatform))}
        />
      )}
      <SettingsRow icon="internaldrive" label={gt`Client Storage`} target="SettingsClientStorage" />
      <SettingsRow icon="stethoscope" label={gt`Diagnostics`} target="SettingsDiagnostics" />
      <SettingsRow
        icon="doc.on.doc"
        label={gt`Open source licenses`}
        target="SettingsOpenSourceLicenses"
      />
      <SettingsRow icon="doc.text" label={gt`Legal`} fullScreenTarget="SettingsLegal" />
      <Pressable
        accessibilityLabel={gt`Version ${{ version: versionLabel }}`}
        accessibilityRole="text"
        disabled={busy}
        onPress={handleVersionPress}
      >
        {versionRow}
      </Pressable>
      {commitShown && commit ? (
        <SettingsRow
          icon="git.commit"
          label={gt({ context: "a git commit" })`Commit`}
          value={commit}
          onPress={() => void tryOpenExternalUrl(appCommitUrl(commit))}
        />
      ) : null}
    </SettingsSection>
  );
}

async function performForkUpdate(options: {
  readonly confirmTitle: string;
  readonly confirmButton: string;
  readonly failureTitle: string;
  readonly onProgress: (progress: ForkDownloadProgress) => void;
  readonly onState: (state: AppUpdateCheckState, settledUntil?: number | null) => void;
  readonly onResetProgress: () => void;
}): Promise<void> {
  try {
    const release = await checkForkRelease();
    if (!release.isNewer) {
      options.onState("current", Date.now() + 3000);
      return;
    }
    options.onState("ready");
    const { tag, apk } = release.manifest;
    const confirmed = await new Promise<boolean>((resolve) => {
      Dialog.confirm({
        title: options.confirmTitle,
        message: `${tag} · ${formatBytes(apk.size)}`,
        confirmText: options.confirmButton,
        onConfirm: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
    if (!confirmed) {
      options.onState("idle");
      return;
    }
    await downloadAndInstallForkRelease(release, options.onProgress, (phase) =>
      options.onState(phase === "downloading" ? "downloading" : "restarting"),
    );
  } catch (error) {
    options.onState("idle");
    options.onResetProgress();
    if (isForkInstallCancelled(error)) return;
    Dialog.alert(options.failureTitle, error instanceof Error ? error.message : String(error));
  }
}

function capitalize(value: string): string {
  return value.length > 0 ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}
