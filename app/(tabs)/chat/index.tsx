import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import {
  FlatList,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Image,
  Modal,
  View as RNView,
} from "react-native";
import { View } from "@/components/ui/view";
import { Text } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useColor } from "@/hooks/useColor";
import {
  Send,
  Trash2,
  X,
  FileText,
  Image as ImageIcon,
  Camera,
  RefreshCw,
  MessageSquare,
} from "lucide-react-native";
import { Spinner } from "@/components/ui/spinner";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Markdown from "react-native-markdown-display";
import { useKeyboardHeight } from "@/hooks/useKeyboardHeight";
import * as ImagePicker from "expo-image-picker";
import { useRouter, useFocusEffect } from "expo-router";
import { trpc } from "@/utils/trpc";
import { useAuth } from "@/hooks/useAuth";
import { useDocumentUploader, useUploadThing } from "@/utils/uploadthing";
import { useToast } from "@/components/ui/toast";
import * as SecureStore from "expo-secure-store";

type Attachment = {
  uri: string;
  name: string;
  type: string;
  mimeType: string;
  url?: string; // UploadThing URL
};

// Define local message type that matches backend output
type Message = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  createdAt: string | Date;
  files?: { id: string; url: string; mimeType: string }[];
};

export default function ChatScreen() {
  const { userId, isLoading: authLoading, isGuest } = useAuth();
  const { toast } = useToast();

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [optimisticMessages, setOptimisticMessages] = useState<Message[]>([]);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [pendingImage, setPendingImage] = useState<Attachment | null>(null);
  const [listLayoutHeight, setListLayoutHeight] = useState(0);

  const accent = useColor("blue");
  const background = useColor("background");
  const muted = useColor("muted");
  const border = useColor("border");
  const text = useColor("text");
  const card = useColor("card");

  const flatListRef = useRef<FlatList>(null);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { keyboardHeight, isKeyboardVisible, keyboardAnimationDuration } =
    useKeyboardHeight();

  const paddingBottom = useRef(new Animated.Value(0)).current;

  // tRPC Hooks
  const utils = trpc.useUtils();

  const [hasStoredApiKey, setHasStoredApiKey] = useState(false);

  // Namespace the storage key
  const namespacedKey = userId ? `${userId}_gemini_api_key` : null;

  // Sync API key status whenever the screen is focused
  useFocusEffect(
    useCallback(() => {
      if (namespacedKey) {
        SecureStore.getItemAsync(namespacedKey).then((key) => {
          setHasStoredApiKey(!!key);
        });
      } else {
        setHasStoredApiKey(false);
      }
    }, [namespacedKey])
  );

  // Reset session when user changes to prevent cross-account leaks
  useEffect(() => {
    setSessionId(null);
    setOptimisticMessages([]);

    // Initial check for API key
    if (namespacedKey) {
      SecureStore.getItemAsync(namespacedKey).then((key) => {
        setHasStoredApiKey(!!key);
      });
    } else {
      setHasStoredApiKey(false);
    }
  }, [userId, namespacedKey]);

  // For Guest mode, we assume they don't use AI or we handle it differently
  // But based on previous logic, guest mode is restricted.
  const hasApiKey = isGuest || hasStoredApiKey;

  const sessionsQuery = trpc.chat.getSessions.useQuery(undefined, {
    enabled: !!userId,
  });
  const sessions = sessionsQuery.data;

  const messagesQuery = trpc.chat.getMessages.useQuery(
    { sessionId: sessionId || "" },
    { enabled: !!sessionId },
  );
  const serverMessages = messagesQuery.data;
  const historyLoading = messagesQuery.isLoading;

  const createSessionMutation = trpc.chat.createSession.useMutation({
    onSuccess: (session: any) => setSessionId(session.id),
  });

  const sendMessageMutation = trpc.chat.sendMessage.useMutation({
    onSuccess: () => {
      if (sessionId) {
        utils.chat.getMessages.invalidate({ sessionId });
      }
    },
  });

  const deleteMessagesMutation = trpc.chat.deleteAllMessages.useMutation({
    onSuccess: () => {
      utils.chat.getMessages.invalidate();
      setOptimisticMessages([]);
      toast({
        title: "History Cleared",
        description: "All messages have been deleted.",
      });
    },
  });

  const handleUploadComplete = async (res: any[], type: "image" | "file") => {
    if (res && res.length > 0 && sessionId) {
      const fileUrl = res[0].ufsUrl || res[0].url;
      const mimeType =
        res[0].type || (type === "image" ? "image/jpeg" : "application/pdf");

      const messageContent =
        type === "image" ? "See attached image" : "See attached file";

      // Create optimistic message for the upload
      const optimisticMsg: Message = {
        id: `temp-${Date.now()}`,
        role: "USER",
        content: messageContent,
        createdAt: new Date(),
        files: [{ id: `temp-f-${Date.now()}`, url: fileUrl, mimeType }],
      };

      setOptimisticMessages((prev) => [...prev, optimisticMsg]);

      try {
        await sendMessageMutation.mutateAsync({
          sessionId,
          content: messageContent,
          file: {
            url: fileUrl,
            mimeType,
          },
        });
      } catch (e) {
        console.error("Failed to send uploaded file message", e);
        setOptimisticMessages((prev) =>
          prev.filter((m) => m.id !== optimisticMsg.id),
        );
      }
    }
  };

  // UploadThing Hooks
  const { startUpload, isUploading: isUploadingImage } = useUploadThing(
    "chatImage",
    {
      onUploadError: (e) => {
        console.error("Upload error:", e.message);
        toast({
          title: "Upload Failed",
          description: "Could not upload image.",
          variant: "error",
        });
      },
    },
  );

  const pickImage = async (source: "library" | "camera") => {
    try {
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.8,
      };

      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setPendingImage({
          uri: asset.uri,
          name: asset.uri.split("/").pop() || "image.jpg",
          type: "image",
          mimeType: asset.mimeType || "image/jpeg",
        });
      }
    } catch (e) {
      console.error("Failed to pick image", e);
    }
  };

  const documentUploader = useDocumentUploader("chatFile" as any, {
    onClientUploadComplete: (res) => handleUploadComplete(res, "file"),
    onUploadError: (error) => console.error("File upload error", error),
  });

  const isUploading = isUploadingImage || documentUploader.isUploading;

  // Initialize session
  useEffect(() => {
    if (userId && sessions) {
      if (sessions.length > 0) {
        setSessionId(sessions[0].id);
      } else if (!createSessionMutation.isPending && !sessionId) {
        createSessionMutation.mutate();
      }
    }
  }, [userId, sessions, sessionId, createSessionMutation]);

  // Remove the useEffect that clears optimistic messages as it's prone to race conditions

  useEffect(() => {
    Animated.timing(paddingBottom, {
      toValue: isKeyboardVisible ? keyboardHeight + insets.bottom : 0,
      duration: keyboardAnimationDuration || 250,
      useNativeDriver: false,
    }).start();
  }, [keyboardHeight, isKeyboardVisible, keyboardAnimationDuration]);

  // Combined messages for display
  const messages = useMemo(() => {
    const serverMsgs = Array.isArray(serverMessages) ? serverMessages : [];
    const processedServer = serverMsgs.map((msg: any) => ({
      ...msg,
      files:
        msg.files ||
        msg.MessageFile ||
        msg.messageFiles ||
        msg.attachments ||
        [],
    }));

    // Deduplicate optimistic messages that are already present in server messages
    const serverIds = new Set(processedServer.map((m: any) => m.content));
    const uniqueOptimistic = optimisticMessages.filter(
      (m) => !serverIds.has(m.content),
    );

    return [...processedServer, ...uniqueOptimistic];
  }, [serverMessages, optimisticMessages]);

  const sendMessage = async (textOverride?: string) => {
    if (!hasApiKey) {
      toast({
        title: "API Key Required",
        description:
          "Please set your Gemini API key in Settings to use the chat.",
        variant: "warning",
      });
      return;
    }

    const messageText = (
      typeof textOverride === "string" ? textOverride : input
    ).trim();

    if (
      (!messageText && !pendingImage) ||
      !sessionId ||
      sendMessageMutation.isPending ||
      isUploadingImage
    )
      return;

    if (pendingImage) {
      const imgToUpload = pendingImage;
      const textToUse = messageText || "See attached image";

      const optimisticMsg: Message = {
        id: `temp-${Date.now()}`,
        role: "USER",
        content: textToUse,
        createdAt: new Date(),
        files: [
          {
            id: `temp-f-${Date.now()}`,
            url: imgToUpload.uri,
            mimeType: imgToUpload.mimeType,
          },
        ],
      };

      setOptimisticMessages((prev) => [...prev, optimisticMsg]);
      setInput("");
      setPendingImage(null);

      try {
        const blob = await fetch(imgToUpload.uri).then((r) => r.blob());
        const file = new File([blob], imgToUpload.name, {
          type: imgToUpload.mimeType || "application/octet-stream",
        });

        // React Native FormData requires a uri property on the file blob
        const RNFormDataCompatibleFile = Object.assign(file, {
          uri: imgToUpload.uri,
        });

        const uploadedFiles = await startUpload([
          RNFormDataCompatibleFile as unknown as File,
        ]);

        if (uploadedFiles && uploadedFiles.length > 0) {
          const fileUrl = uploadedFiles[0].ufsUrl || uploadedFiles[0].url;

          await sendMessageMutation.mutateAsync({
            sessionId,
            content: textToUse,
            file: {
              url: fileUrl,
              mimeType: imgToUpload.mimeType,
            },
          });
        }
      } catch (e) {
        console.error("Failed to upload/send image message", e);
        setOptimisticMessages((prev) =>
          prev.filter((m) => m.id !== optimisticMsg.id),
        );
      }
      return;
    }

    if (!messageText) return;

    const optimisticMsg: Message = {
      id: `temp-${Date.now()}`,
      role: "USER",
      content: messageText,
      createdAt: new Date(),
      files: [],
    };

    setOptimisticMessages((prev) => [...prev, optimisticMsg]);
    setInput("");

    try {
      await sendMessageMutation.mutateAsync({
        sessionId,
        content: messageText,
      });
    } catch (e) {
      setOptimisticMessages((prev) =>
        prev.filter((m) => m.id !== optimisticMsg.id),
      );
      console.error("Failed to send message", e);
    }
  };

  const renderMessage = ({ item }: { item: Message }) => {
    const isUser = item.role === "USER";
    const messageFiles = item.files || [];

    return (
      <View
        key={item.id}
        style={[
          styles.messageContainer,
          isUser ? styles.userMessage : styles.botMessage,
          {
            backgroundColor: isUser ? accent : card,
            borderWidth: isUser ? 0 : 1,
            borderColor: border,
          },
        ]}
      >
        <Text
          style={{
            fontSize: 10,
            marginBottom: 4,
            color: isUser ? "rgba(255,255,255,0.75)" : muted,
            fontWeight: "600",
            letterSpacing: 0.4,
          }}
        >
          {isUser ? "YOU" : "ROE"}
        </Text>

        {messageFiles.map((file) => (
          <View
            key={file.id || Math.random().toString()}
            style={{ marginBottom: 8 }}
          >
            {file.mimeType.startsWith("image") ? (
              <TouchableOpacity onPress={() => setSelectedImage(file.url)}>
                <Image
                  source={{ uri: file.url }}
                  style={{ width: "100%", height: 180, borderRadius: 12 }}
                  resizeMode="cover"
                />
              </TouchableOpacity>
            ) : (
              <View style={styles.filePlaceholder}>
                <FileText size={18} color={isUser ? "#fff" : text} />
                <Text
                  style={{
                    fontSize: 13,
                    color: isUser ? "#fff" : text,
                    fontWeight: "500",
                  }}
                >
                  Document
                </Text>
              </View>
            )}
          </View>
        ))}

        {isUser ? (
          <Text style={{ color: "#fff", fontSize: 15, lineHeight: 21 }}>
            {item.content}
          </Text>
        ) : (
          <Markdown
            style={{
              body: { color: text, fontSize: 15, lineHeight: 22 },
              paragraph: { marginTop: 0, marginBottom: 8 },
            }}
          >
            {item.content}
          </Markdown>
        )}
      </View>
    );
  };

  const isScreenLoading =
    authLoading || historyLoading || createSessionMutation.isPending;

  if (isGuest) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: background,
          justifyContent: "center",
          padding: 24,
        }}
      >
        <View style={{ alignItems: "center", marginBottom: 28 }}>
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 20,
              backgroundColor: card,
              borderWidth: 1,
              borderColor: border,
              justifyContent: "center",
              alignItems: "center",
              marginBottom: 20,
            }}
          >
            <MessageSquare size={28} color={accent} />
          </View>
          <Text
            style={{
              fontSize: 22,
              fontWeight: "700",
              textAlign: "center",
              marginBottom: 10,
              color: text,
            }}
          >
            Sign in for Roe Chat
          </Text>
          <Text
            style={{
              textAlign: "center",
              fontSize: 15,
              color: text,
              opacity: 0.7,
              lineHeight: 22,
              paddingHorizontal: 16,
            }}
          >
            Sign in or link an account to ask questions and save your conversation history.
          </Text>
        </View>

        <Button onPress={() => router.push("/(auth)/login")} variant="outline">
          <Text style={{ fontWeight: "600", fontSize: 15 }}>
            Sign In to Continue
          </Text>
        </Button>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: background }}>
      {/* Clean Sleek Header */}
      <RNView
        style={[
          styles.topBar,
          {
            paddingTop: insets.top + 10,
            borderBottomColor: border,
            backgroundColor: background,
          },
        ]}
      >
        <RNView>
          <Text style={{ fontSize: 20, fontWeight: "700", color: text }}>
            Roe
          </Text>
          <Text style={{ fontSize: 12, color: text, opacity: 0.55 }}>
            Islamic companion
          </Text>
        </RNView>

        <RNView style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <TouchableOpacity
            onPress={() => utils.chat.getMessages.invalidate()}
            activeOpacity={0.7}
            style={[
              styles.headerBtn,
              { backgroundColor: card, borderColor: border },
            ]}
          >
            <RefreshCw size={16} color={text} opacity={0.75} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => deleteMessagesMutation.mutate()}
            activeOpacity={0.7}
            style={[
              styles.headerBtn,
              { backgroundColor: card, borderColor: border },
            ]}
          >
            <Trash2 size={16} color={text} opacity={0.75} />
          </TouchableOpacity>
        </RNView>
      </RNView>

      <Animated.View style={{ flex: 1, paddingBottom }}>
        <FlatList
          ref={flatListRef}
          data={messages}
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            { padding: 16, paddingTop: 16, paddingBottom: 24, gap: 12 },
            messages.length === 0 && { flexGrow: 1 },
          ]}
          style={{ flex: 1 }}
          onLayout={(e) => {
            const newHeight = e.nativeEvent.layout.height;
            setListLayoutHeight(newHeight);
            setTimeout(() => {
              flatListRef.current?.scrollToEnd({ animated: true });
            }, 100);
          }}
          onContentSizeChange={(_contentWidth, contentHeight) => {
            if (contentHeight > listLayoutHeight) {
              setTimeout(() => {
                flatListRef.current?.scrollToEnd({ animated: true });
              }, 100);
            }
          }}
          ListEmptyComponent={
            !isScreenLoading ? (
              <View style={styles.emptyState}>
                <Text style={[styles.emptyTitle, { color: text }]}>
                  Ask anything about prayer, fiqh, or daily guidance.
                </Text>
                <Text style={[styles.emptySub, { color: text }]}>
                  Messages are private to your account.
                </Text>
              </View>
            ) : null
          }
        />

        {(sendMessageMutation.isPending || isUploading || isScreenLoading) && (
          <View style={styles.loadingContainer}>
            <Spinner size="sm" />
            <Text variant="caption" style={{ fontSize: 12 }}>
              {isUploading
                ? "Uploading file..."
                : sendMessageMutation.isPending
                  ? "Roe is thinking..."
                  : "Connecting..."}
            </Text>
          </View>
        )}

        {pendingImage && (
          <View
            style={{
              padding: 16,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: border,
              backgroundColor: background,
              flexDirection: "row",
              alignItems: "flex-start",
            }}
          >
            <View style={{ position: "relative" }}>
              <Image
                source={{ uri: pendingImage.uri }}
                style={{ width: 80, height: 80, borderRadius: 12 }}
              />
              <TouchableOpacity
                onPress={() => setPendingImage(null)}
                style={{
                  position: "absolute",
                  top: -8,
                  right: -8,
                  backgroundColor: card,
                  borderRadius: 12,
                  padding: 4,
                  borderWidth: 1,
                  borderColor: border,
                }}
              >
                <X size={14} color={text} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {userId && (
          <View
            style={[
              styles.inputContainer,
              { borderTopColor: border, backgroundColor: background },
              pendingImage && { borderTopWidth: 0 },
            ]}
          >
            <TouchableOpacity
              onPress={() => pickImage("library")}
              disabled={isUploading}
              style={{ padding: 4 }}
            >
              <ImageIcon
                size={22}
                color={text}
                style={{ opacity: isUploading ? 0.3 : 0.6 }}
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => pickImage("camera")}
              style={{ padding: 4 }}
              disabled={isUploading}
            >
              <Camera
                size={22}
                color={text}
                style={{ opacity: isUploading ? 0.3 : 0.6 }}
              />
            </TouchableOpacity>

            <Input
              value={input}
              onChangeText={setInput}
              placeholder="Ask Roe..."
              containerStyle={{ flex: 1 }}
              inputStyle={{ height: 44 }}
              onSubmitEditing={(e: any) => sendMessage(e.nativeEvent.text)}
              blurOnSubmit={false}
              disabled={isUploading}
            />

            <TouchableOpacity
              onPress={() => sendMessage()}
              disabled={
                !input.trim() || sendMessageMutation.isPending || isUploading
              }
              style={[
                styles.sendBtn,
                { backgroundColor: input.trim() ? accent : muted },
              ]}
            >
              {sendMessageMutation.isPending ? (
                <Spinner size="sm" />
              ) : (
                <Send size={20} color={input.trim() ? "#fff" : text} />
              )}
            </TouchableOpacity>
          </View>
        )}
      </Animated.View>

      <Modal
        visible={!!selectedImage}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setSelectedImage(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setSelectedImage(null)}
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.9)",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <View
            style={{ position: "absolute", top: 60, right: 30, zIndex: 10 }}
          >
            <TouchableOpacity onPress={() => setSelectedImage(null)}>
              <X size={30} color="#fff" />
            </TouchableOpacity>
          </View>
          {selectedImage && (
            <Image
              source={{ uri: selectedImage }}
              style={{ width: "95%", height: "80%" }}
              resizeMode="contain"
            />
          )}
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  messageContainer: {
    padding: 12,
    paddingHorizontal: 15,
    borderRadius: 16,
    maxWidth: "85%",
  },
  userMessage: { alignSelf: "flex-end", borderBottomRightRadius: 4 },
  botMessage: { alignSelf: "flex-start", borderBottomLeftRadius: 4 },
  filePlaceholder: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.1)",
    padding: 12,
    borderRadius: 12,
    gap: 10,
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  emptyTitle: {
    textAlign: "center",
    fontWeight: "600",
    fontSize: 16,
    opacity: 0.7,
    lineHeight: 22,
  },
  emptySub: {
    marginTop: 6,
    textAlign: "center",
    fontSize: 13,
    opacity: 0.45,
  },
  loadingContainer: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 12,
    borderTopWidth: 1,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
});
