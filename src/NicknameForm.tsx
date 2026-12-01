import { useForm } from "react-hook-form";
import { updateProfile, type Profile } from "./api";

type Props = {
  initial: Profile;
};

export function NicknameForm({ initial }: Props) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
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
      <input id="nickname" type="text" {...register("nickname")} />
      <button type="submit" disabled={isSubmitting}>
        保存
      </button>
    </form>
  );
}
