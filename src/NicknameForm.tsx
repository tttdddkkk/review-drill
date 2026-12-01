import { useForm } from "react-hook-form";
import { updateProfile, type Profile } from "./api";

type Props = {
  initial: Profile;
};

const MIN_LENGTH = 2;
const MAX_LENGTH = 20;
const RESERVED = ["admin", "root", "support"];

function validateNickname(value: string): true | string {
  const trimmed = value.trim();
  if (trimmed.length === 0) return "ニックネームを入力してください。";
  if (trimmed.length < MIN_LENGTH || trimmed.length > MAX_LENGTH) {
    return `${MIN_LENGTH}〜${MAX_LENGTH}文字で入力してください。`;
  }
  if (!/^\w+$/.test(trimmed)) {
    return "英数字とアンダースコアのみ使えます。";
  }
  if (RESERVED.includes(trimmed.toLowerCase())) {
    return "このニックネームは使えません。";
  }
  return true;
}

export function NicknameForm({ initial }: Props) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isValid },
  } = useForm<Profile>({ defaultValues: initial });

  const onSubmit = async (values: Profile) => {
    try {
      const saved = await updateProfile(values);
      reset(saved);
    } catch {
      setError("root.server", { message: "保存に失敗しました。" });
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      {errors.root?.server && <p role="alert">{errors.root.server.message}</p>}
      <label htmlFor="nickname">ニックネーム</label>
      <input
        id="nickname"
        type="text"
        aria-invalid={errors.nickname ? true : undefined}
        {...register("nickname", { validate: validateNickname })}
      />
      {errors.nickname && <p role="alert">{errors.nickname.message}</p>}
      <button type="submit" disabled={isSubmitting || !isValid}>
        保存
      </button>
    </form>
  );
}
