from django.urls import path

from . import views

urlpatterns = [
    path("signup/", views.SignupView.as_view(), name="signup"),
    path("login/", views.LoginView.as_view(), name="login"),
    path("refresh/", views.RefreshView.as_view(), name="token-refresh"),
    path("me/", views.MeView.as_view(), name="me"),
    path("organization/", views.OrganizationView.as_view(), name="organization"),
    path("team/", views.TeamView.as_view(), name="team"),
    path("invitations/", views.InvitationCreateView.as_view(), name="invitation-create"),
    path("invitations/accept/", views.InvitationAcceptView.as_view(), name="invitation-accept"),
]
