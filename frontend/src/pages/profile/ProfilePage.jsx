import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  KeyRound,
  LogOut,
  Mail,
  Phone,
  Shield,
  UserCircle,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { employeeService } from "../../services/employeeService";
import { extractApiErrorMessage } from "../../utils/errors";
import { formatDisplayDate } from "../../utils/projects";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";

const ROLE_BADGES = {
  admin: "border-indigo-200 bg-indigo-50 text-indigo-700",
  manager: "border-amber-200 bg-amber-50 text-amber-700",
  employee: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

export function ProfilePage() {
  const { user, refreshProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [profileForm, setProfileForm] = useState({
    full_name: "",
    department: "",
    job_title: "",
    phone: "",
  });
  const [profileErrors, setProfileErrors] = useState({});
  const [profileErrorMsg, setProfileErrorMsg] = useState("");
  const [profileSuccessMsg, setProfileSuccessMsg] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const [passwordForm, setPasswordForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordErrorMsg, setPasswordErrorMsg] = useState("");
  const [passwordSuccessMsg, setPasswordSuccessMsg] = useState("");
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  useEffect(() => {
    refreshProfile().catch(() => {});
  }, [refreshProfile]);

  useEffect(() => {
    if (!user) return;
    setProfileForm({
      full_name: user.full_name || "",
      department: user.department || "",
      job_title: user.job_title || "",
      phone: user.phone || "",
    });
  }, [user]);

  const handleProfileChange = (field) => (event) => {
    setProfileForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handlePasswordChange = (field) => (event) => {
    setPasswordForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const validateProfile = () => {
    const errors = {};
    if (profileForm.full_name.trim().length < 2) {
      errors.full_name = "Full name must be at least 2 characters.";
    }
    setProfileErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    setProfileErrorMsg("");
    setProfileSuccessMsg("");
    if (!validateProfile() || !user) return;

    setIsSavingProfile(true);
    try {
      await employeeService.update(user.id, {
        full_name: profileForm.full_name.trim(),
        department: profileForm.department.trim() || null,
        job_title: profileForm.job_title.trim() || null,
        phone: profileForm.phone.trim() || null,
      });
      await refreshProfile();
      setProfileSuccessMsg("Profile details updated successfully.");
    } catch (error) {
      setProfileErrorMsg(
        extractApiErrorMessage(error, "Failed to update profile.")
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  const validatePassword = () => {
    const errors = {};
    if (!passwordForm.current_password) {
      errors.current_password = "Current password is required.";
    }
    if (passwordForm.new_password.length < 8) {
      errors.new_password = "New password must be at least 8 characters.";
    } else if (passwordForm.new_password === passwordForm.current_password) {
      errors.new_password = "New password must differ from your current password.";
    }
    if (passwordForm.confirm_password !== passwordForm.new_password) {
      errors.confirm_password = "Passwords do not match.";
    }
    setPasswordErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleUpdatePassword = async (event) => {
    event.preventDefault();
    setPasswordErrorMsg("");
    setPasswordSuccessMsg("");
    if (!validatePassword()) return;

    setIsChangingPassword(true);
    try {
      await employeeService.changePassword(
        passwordForm.current_password,
        passwordForm.new_password
      );
      setPasswordForm({
        current_password: "",
        new_password: "",
        confirm_password: "",
      });
      setPasswordSuccessMsg(
        "Password updated successfully. Active refresh sessions have been revoked."
      );
    } catch (error) {
      setPasswordErrorMsg(
        extractApiErrorMessage(error, "Failed to update password.")
      );
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const roleBadge = ROLE_BADGES[user?.role] || ROLE_BADGES.employee;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Profile &amp; Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your personal details, password, and active session.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="h-fit">
          <CardHeader
            title="Account Summary"
            action={<UserCircle className="h-5 w-5 text-slate-400" />}
          />
          <CardBody className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-base font-semibold text-slate-900">
                  {user?.full_name}
                </p>
                <p className="text-xs text-slate-500">{user?.email}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${roleBadge}`}
                >
                  {user?.role}
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    user?.is_active
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {user?.is_active ? "Active" : "Inactive"}
                </span>
              </div>
            </div>

            <dl className="space-y-3 border-t border-slate-100 pt-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-slate-500">
                  <Mail className="h-3.5 w-3.5 text-slate-400" />
                  Email
                </dt>
                <dd className="font-medium text-slate-800">{user?.email}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-slate-500">
                  <Shield className="h-3.5 w-3.5 text-slate-400" />
                  Role
                </dt>
                <dd className="font-medium capitalize text-slate-800">
                  {user?.role}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-slate-500">
                  <Building2 className="h-3.5 w-3.5 text-slate-400" />
                  Department
                </dt>
                <dd className="font-medium text-slate-800">
                  {user?.department || "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-slate-500">
                  <Briefcase className="h-3.5 w-3.5 text-slate-400" />
                  Job Title
                </dt>
                <dd className="font-medium text-slate-800">
                  {user?.job_title || "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-slate-500">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  Phone
                </dt>
                <dd className="font-medium text-slate-800">
                  {user?.phone || "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-slate-500">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  Member Since
                </dt>
                <dd className="font-medium text-slate-800">
                  {formatDisplayDate(user?.created_at)}
                </dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader
              title="Personal Information"
              subtitle="Update your profile details. Email and role are managed by Administrators."
            />
            <CardBody>
              <form onSubmit={handleSaveProfile} noValidate className="space-y-4">
                {profileErrorMsg && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <span>{profileErrorMsg}</span>
                  </div>
                )}

                {profileSuccessMsg && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{profileSuccessMsg}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input
                    id="profile-email"
                    name="email"
                    label="Work email"
                    value={user?.email || ""}
                    disabled
                    className="bg-slate-50 text-slate-500"
                  />
                  <Input
                    id="profile-role"
                    name="role"
                    label="Role"
                    value={user?.role || ""}
                    disabled
                    className="bg-slate-50 capitalize text-slate-500"
                  />
                </div>

                <Input
                  id="profile-full-name"
                  name="full_name"
                  label="Full name"
                  value={profileForm.full_name}
                  onChange={handleProfileChange("full_name")}
                  error={profileErrors.full_name}
                  required
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <Input
                    id="profile-department"
                    name="department"
                    label="Department"
                    placeholder="Engineering"
                    value={profileForm.department}
                    onChange={handleProfileChange("department")}
                  />
                  <Input
                    id="profile-job-title"
                    name="job_title"
                    label="Job title"
                    placeholder="Software Engineer"
                    value={profileForm.job_title}
                    onChange={handleProfileChange("job_title")}
                  />
                  <Input
                    id="profile-phone"
                    name="phone"
                    label="Phone"
                    placeholder="+1-555-0100"
                    value={profileForm.phone}
                    onChange={handleProfileChange("phone")}
                  />
                </div>

                <div className="flex justify-end border-t border-slate-100 pt-4">
                  <Button type="submit" isLoading={isSavingProfile}>
                    Save profile
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Security & Password"
              subtitle="Update your password. Changing your password revokes other active refresh sessions."
              action={<KeyRound className="h-4 w-4 text-slate-400" />}
            />
            <CardBody className="space-y-6">
              <form onSubmit={handleUpdatePassword} noValidate className="space-y-4">
                {passwordErrorMsg && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <span>{passwordErrorMsg}</span>
                  </div>
                )}

                {passwordSuccessMsg && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{passwordSuccessMsg}</span>
                  </div>
                )}

                <Input
                  id="current-password"
                  name="current_password"
                  type="password"
                  label="Current password"
                  autoComplete="current-password"
                  value={passwordForm.current_password}
                  onChange={handlePasswordChange("current_password")}
                  error={passwordErrors.current_password}
                  required
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input
                    id="new-password"
                    name="new_password"
                    type="password"
                    label="New password"
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={passwordForm.new_password}
                    onChange={handlePasswordChange("new_password")}
                    error={passwordErrors.new_password}
                    required
                  />
                  <Input
                    id="confirm-password"
                    name="confirm_password"
                    type="password"
                    label="Confirm new password"
                    autoComplete="new-password"
                    value={passwordForm.confirm_password}
                    onChange={handlePasswordChange("confirm_password")}
                    error={passwordErrors.confirm_password}
                    required
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleLogout}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </Button>
                  <Button type="submit" isLoading={isChangingPassword}>
                    Update password
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
