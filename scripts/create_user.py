import argparse
import getpass

from app.database import SessionLocal
from app.models import User
from app.services.auth import hash_password

ROLES = ("operator", "maintenance", "manager", "admin")


def main() -> None:
    parser = argparse.ArgumentParser(description="Create or update a SANAD user.")
    parser.add_argument("username")
    parser.add_argument("--name", required=True, help="Display name")
    parser.add_argument("--role", choices=ROLES, default="operator")
    args = parser.parse_args()

    password = getpass.getpass("Password: ")
    confirmation = getpass.getpass("Confirm password: ")
    if password != confirmation:
        raise SystemExit("Passwords do not match.")
    if len(password) < 12:
        raise SystemExit("Password must contain at least 12 characters.")

    username = args.username.strip().lower()
    with SessionLocal.begin() as db:
        user = db.query(User).filter(User.username == username).one_or_none()
        if user is None:
            user = User(username=username)
            db.add(user)
        user.display_name = args.name.strip()
        user.role = args.role
        user.password_hash = hash_password(password)
        user.active = True
    print(f"User {username} synchronized with role {args.role}.")


if __name__ == "__main__":
    main()
