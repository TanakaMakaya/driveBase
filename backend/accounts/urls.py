from django.urls import path

from . import auth_extras, views

urlpatterns = [
    path("signup/", views.SignupView.as_view(), name="signup"),
    path("login/", views.LoginView.as_view(), name="login"),
    path("password-reset/", auth_extras.PasswordResetRequestView.as_view(), name="password-reset"),
    path("password-reset/confirm/", auth_extras.PasswordResetConfirmView.as_view(), name="password-reset-confirm"),
    path("google/", auth_extras.GoogleSignInView.as_view(), name="google-signin"),
    path("refresh/", views.RefreshView.as_view(), name="token-refresh"),
    path("me/", views.MeView.as_view(), name="me"),
    path("organization/", views.OrganizationView.as_view(), name="organization"),
    path("team/", views.TeamView.as_view(), name="team"),
    path("invitations/", views.InvitationCreateView.as_view(), name="invitation-create"),
    path("invitations/accept/", views.InvitationAcceptView.as_view(), name="invitation-accept"),
]
