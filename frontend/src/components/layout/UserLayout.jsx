import { useEffect, useRef, useState } from 'react';
import { Outlet, Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import LogoMark from '../common/LogoMark';
import Icon from '../common/Icon';
import './UserLayout.css';

const NAV_ITEMS = [
  { to: '/user/home', label: 'Beranda', icon: 'home' },
  { to: '/user/camera', label: 'Scan Wajah', icon: 'scan' },
  { to: '/user/history', label: 'Riwayat', icon: 'history' },
];

// Menu akun: tutup saat klik di luar, tekan Escape, atau memilih salah satu item
const AccountMenu = ({ user, onLogout }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const label = user?.email || user?.username;

  return (
    <div className="nav-account" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className="nav-account-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="nav-account-menu"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="nav-avatar" aria-hidden="true">
          <Icon name="user" size={20} />
        </span>
        <span className="nav-account-label" title={label}>{label}</span>
        <Icon name="chevronDown" size={16} className={`nav-chevron${open ? ' is-open' : ''}`} />
      </button>

      {open && (
        <div className="nav-menu" id="nav-account-menu" role="menu">
          <div className="nav-menu-head">
            <strong>{user?.username}</strong>
            {user?.email && <span>{user.email}</span>}
          </div>
          <Link to="/user/history" className="nav-menu-item" role="menuitem" onClick={() => setOpen(false)}>
            <Icon name="history" size={18} /> Riwayat scan
          </Link>
          <button type="button" className="nav-menu-item is-danger" role="menuitem" onClick={onLogout}>
            <Icon name="logout" size={18} /> Keluar
          </button>
        </div>
      )}
    </div>
  );
};

const UserLayout = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="user-layout">
      <header className="user-navbar">
        <div className="navbar-container">
          <Link to="/user/home" className="nav-logo" aria-label="WajahKu, ke beranda">
            <LogoMark />
          </Link>

          <nav className="nav-links" aria-label="Menu utama">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}
              >
                <Icon name={item.icon} size={20} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="nav-user">
            <AccountMenu user={user} onLogout={handleLogout} />
          </div>
        </div>
      </header>

      <main className="user-content">
        <Outlet context={{ user }} />
      </main>
    </div>
  );
};

export default UserLayout;
