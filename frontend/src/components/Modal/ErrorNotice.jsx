import { useEffect, useRef } from 'react';

export default function ErrorNotice({ message }) {
  const notice = useRef(null);
  useEffect(() => {
    notice.current.focus();
  }, [message]);
  return <p className="flow-error" role="alert" tabIndex={-1} ref={notice}>{message}</p>;
}
