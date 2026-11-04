// The logo lives here only. To use a transparent version later, replace the file and this one import.
import logo from '../assets/logo.jpg';

export default function Logo({ className = 'h-16' }) {
  return <img src={logo} alt="Mass Group" className={className} />;
}
